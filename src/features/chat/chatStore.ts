// The open conversations and the replies being written into them. It lives above ChatWindow so a reply
// keeps streaming into its own chat while the user looks at another one.
import { getChatSession } from '../../services/api';
import { ChatStreamEvent, streamMessage, type ChatStreamMessage } from '../../services/chatStream';
import * as Sentry from '../../lib/sentry';
import { MessageRole, MessageType, type ChatMessage } from '../../types/interfaces';

export const ReplyPhase = {
  IDLE: 'idle',
  /** Waiting for the server to accept the message. */
  SENDING: 'sending',
  STREAMING: 'streaming',
  /** No stream (page reloaded or connection dropped): the chat is re-read until the reply is done. */
  POLLING: 'polling',
} as const;

export type ReplyPhase = typeof ReplyPhase[keyof typeof ReplyPhase];

export interface Conversation {
  uuid?: string;
  messages: ChatMessage[];
  phase: ReplyPhase;
  loading: boolean;
  /** The saved chat could not be read. */
  failed: boolean;
}

export interface ChatStoreEvents {
  /** The message was saved and charged. */
  onAccepted: (conversationId: string, chat: { _id: string; uuid: string; name: string }, botId: string) => void;
  onTitle: (uuid: string, name: string) => void;
  /** The server reported the balance: after a charge, or after a refund. */
  onCredits: (credits: number) => void;
  /** A reply that was polled for is done; the balance may have changed. */
  onSettled: () => void;
  /** Gave up waiting for a reply. */
  onReplyLost: () => void;
}

const POLL_INTERVAL_MS = 1500;
const MAX_POLL_WAIT_MS = 90_000;
const MAX_POLL_FAILURES = 3;
const EMPTY_CONVERSATION: Conversation = { messages: [], phase: ReplyPhase.IDLE, loading: false, failed: false };

export class ChatStore {
  private conversations = new Map<string, Conversation>();
  // A new chat keeps the temporary id it was sent under after it gets its uuid.
  private idByUuid = new Map<string, string>();
  private listeners = new Set<() => void>();
  private streams = new Set<AbortController>();
  private polls = new Map<string, { timer?: number }>();
  private events: () => ChatStoreEvents;

  constructor(events: () => ChatStoreEvents) {
    this.events = events;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get = (id: string): Conversation => this.conversations.get(id) ?? EMPTY_CONVERSATION;

  idFor = (uuid: string): string => this.idByUuid.get(uuid) ?? uuid;

  /** Reads a saved chat. Does nothing while a reply is already being followed. */
  async open(uuid: string) {
    const id = this.idFor(uuid);
    if (this.get(id).phase !== ReplyPhase.IDLE) return;
    this.update(id, { uuid, loading: true, failed: false });
    const before = this.get(id).messages;
    try {
      const { data } = await getChatSession(uuid);
      // A message sent while this was loading is newer than what was read.
      if (this.get(id).messages !== before || this.get(id).phase !== ReplyPhase.IDLE) return;
      this.update(id, { messages: data.messages });
      if (!data.can_message) this.poll(id, uuid);
    } catch (error) {
      Sentry.captureException(error, { extra: { chat: uuid } });
      console.error('Error fetching chat:', error);
      this.update(id, { failed: true });
    } finally {
      this.update(id, { loading: false });
    }
  }

  /** Resolves once the server has accepted the message; the reply then streams into the conversation. */
  send(id: string, botId: string, text: string): Promise<void> {
    return new Promise((resolve, reject) => void this.stream(id, botId, text, resolve, reject));
  }

  /** Stops following replies. The server still finishes and saves them. */
  dispose() {
    this.streams.forEach((stream) => stream.abort());
    this.polls.forEach((poll) => window.clearTimeout(poll.timer));
    this.polls.clear();
  }

  private async stream(id: string, botId: string, text: string, accept: () => void, refuse: (error: unknown) => void) {
    const chatId = this.get(id).uuid;
    const controller = new AbortController();
    this.streams.add(controller);
    this.update(id, { phase: ReplyPhase.SENDING });
    let accepted = false;
    let finished = false;
    let failure: unknown = new Error('The reply stream ended early');

    try {
      await streamMessage({ message: text, chat_id: chatId, chatbot_id: botId }, (message) => {
        this.apply(id, botId, message);
        if (message.event === ChatStreamEvent.SESSION) {
          accepted = true;
          accept();
        }
        if (message.event === ChatStreamEvent.DONE || message.event === ChatStreamEvent.ERROR) finished = true;
      }, controller.signal);
    } catch (error) {
      failure = error;
    } finally {
      this.streams.delete(controller);
    }

    if (!accepted) {
      this.update(id, { phase: ReplyPhase.IDLE });
      refuse(failure);
    } else if (!finished && !controller.signal.aborted) {
      this.poll(id, this.get(id).uuid!);
    }
  }

  private apply(id: string, botId: string, message: ChatStreamMessage) {
    const { messages } = this.get(id);
    switch (message.event) {
      case ChatStreamEvent.SESSION: {
        const { chat, user_message, reply_id } = message.data;
        this.idByUuid.set(chat.uuid, id);
        const reply: ChatMessage = { _id: reply_id, role: MessageRole.ASSISTANT, type: MessageType.TEXT, text: '', updatedAt: new Date().toISOString() };
        this.update(id, { uuid: chat.uuid, messages: [...messages, user_message, reply], phase: ReplyPhase.STREAMING, failed: false });
        this.events().onAccepted(id, chat, botId);
        this.events().onCredits(message.data.credits);
        break;
      }
      case ChatStreamEvent.DELTA: {
        const reply = messages[messages.length - 1];
        this.update(id, { messages: [...messages.slice(0, -1), { ...reply, text: reply.text + message.data.text }] });
        break;
      }
      case ChatStreamEvent.DONE:
      case ChatStreamEvent.ERROR: {
        const final = message.data.message;
        this.update(id, { messages: messages.map((m) => (m._id === final._id ? final : m)), phase: ReplyPhase.IDLE });
        if (message.event === ChatStreamEvent.ERROR) this.events().onCredits(message.data.credits);
        break;
      }
      case ChatStreamEvent.TITLE:
        this.events().onTitle(this.get(id).uuid!, message.data.name);
        break;
    }
  }

  private poll(id: string, uuid: string) {
    window.clearTimeout(this.polls.get(id)?.timer);
    const poll: { timer?: number } = {};
    this.polls.set(id, poll);
    this.update(id, { phase: ReplyPhase.POLLING });
    const startedAt = Date.now();
    let failures = 0;

    const stop = () => {
      this.polls.delete(id);
      this.update(id, { phase: ReplyPhase.IDLE });
    };
    const next = () => {
      poll.timer = window.setTimeout(read, POLL_INTERVAL_MS);
    };
    const read = async () => {
      try {
        const { data } = await getChatSession(uuid);
        if (this.polls.get(id) !== poll) return;
        failures = 0;
        this.update(id, { messages: data.messages });
        if (data.can_message) {
          stop();
          this.events().onSettled();
          return;
        }
      } catch (error) {
        if (this.polls.get(id) !== poll) return;
        failures += 1;
        console.error('Error fetching new messages:', error);
      }
      // Never leave the user locked out: unlock the input and tell them what happened.
      if (failures >= MAX_POLL_FAILURES || Date.now() - startedAt > MAX_POLL_WAIT_MS) {
        stop();
        this.events().onReplyLost();
        return;
      }
      next();
    };
    next();
  }

  private update(id: string, patch: Partial<Conversation>) {
    this.conversations.set(id, { ...this.get(id), ...patch });
    this.listeners.forEach((listener) => listener());
  }
}

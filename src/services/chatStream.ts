// Reads POST /chat/message/stream (Server-Sent Events). EventSource cannot POST or send a Bearer
// header, so the stream is read with fetch.
import type { ChatMessage } from '../types/interfaces';
import { BASE_URL, getAccessToken, refreshOrSignOut } from './api';

/** Event names sent by the backend (backend/src/utils/sse.ts). */
export const ChatStreamEvent = {
  SESSION: 'session',
  DELTA: 'delta',
  DONE: 'done',
  ERROR: 'error',
} as const;

export type ChatStreamMessage =
  | { event: typeof ChatStreamEvent.SESSION; data: { chat: { _id: string; uuid: string; name: string }; user_message: ChatMessage; reply_id: string; credits: number } }
  | { event: typeof ChatStreamEvent.DELTA; data: { text: string } }
  | { event: typeof ChatStreamEvent.DONE; data: { message: ChatMessage } }
  | { event: typeof ChatStreamEvent.ERROR; data: { message: ChatMessage; credits: number } };

export class InsufficientCreditsError extends Error {}

/** The server does not offer chat in the visitor's country. */
export class RegionUnavailableError extends Error {}

const INSUFFICIENT_CREDITS_CODE = '1000';
// "Unavailable For Legal Reasons" (backend/src/middlewares/region.middleware.ts).
const REGION_BLOCKED_STATUS = 451;
// The server sends something at least every 15 s; this much silence means the connection is dead.
const SILENCE_TIMEOUT_MS = 45_000;
const EVENT_SEPARATOR = '\n\n';

interface SendBody {
  message: string;
  chat_id?: string;
  chatbot_id?: string;
}

function post(body: SendBody, signal: AbortSignal) {
  return fetch(`${BASE_URL}/chat/message/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
    body: JSON.stringify(body),
    signal,
  });
}

function parseEvent(block: string): ChatStreamMessage | null {
  let event = '';
  let data = '';
  for (const line of block.split('\n')) {
    if (line.startsWith('event: ')) event = line.slice('event: '.length);
    else if (line.startsWith('data: ')) data += line.slice('data: '.length);
  }
  // Blocks without both are keep-alive comments.
  return event && data ? ({ event, data: JSON.parse(data) } as ChatStreamMessage) : null;
}

/**
 * Sends a message and reports every event of the reply. Rejects if the message is refused or the
 * connection breaks. It never sends a message twice: that could charge the user twice.
 */
export async function streamMessage(body: SendBody, onEvent: (message: ChatStreamMessage) => void, signal: AbortSignal): Promise<void> {
  const connection = new AbortController();
  const abort = () => connection.abort();
  signal.addEventListener('abort', abort);
  let silence = window.setTimeout(abort, SILENCE_TIMEOUT_MS);

  try {
    let response = await post(body, connection.signal);
    // A 401 is refused before anything is saved, so this one retry is safe.
    if (response.status === 401) {
      await refreshOrSignOut();
      response = await post(body, connection.signal);
    }
    if (!response.ok || !response.body) {
      const error = await response.json().catch(() => ({}));
      if (error.status === INSUFFICIENT_CREDITS_CODE) throw new InsufficientCreditsError(error.message);
      if (response.status === REGION_BLOCKED_STATUS) throw new RegionUnavailableError(error.message);
      throw new Error(error.message || `Request failed with status ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      window.clearTimeout(silence);
      silence = window.setTimeout(abort, SILENCE_TIMEOUT_MS);
      // stream: true keeps a multi-byte character split across two chunks intact.
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(EVENT_SEPARATOR);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        const message = parseEvent(block);
        if (message) onEvent(message);
      }
    }
  } finally {
    window.clearTimeout(silence);
    signal.removeEventListener('abort', abort);
  }
}

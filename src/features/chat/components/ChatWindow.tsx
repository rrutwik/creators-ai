import React, { useState, useRef, useEffect, useSyncExternalStore } from 'react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { Avatar, AvatarFallback } from '../../../components/ui/avatar';
import { Send, Menu, MoreVertical, ArrowLeft, LogOut, Coins } from 'lucide-react';
import { MessageRole, type ChatDetails, type ReligiousBot } from '../../../types/interfaces';
import { MessageList } from "./MessageList";
import { ReplyPhase, type ChatStore } from '../chatStore';
import { InsufficientCreditsError, RegionUnavailableError } from '../../../services/chatStream';
import { useTranslation } from 'react-i18next';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '../../../components/ui/dropdown-menu';
import * as Sentry from "../../../lib/sentry";
import { toast } from 'sonner';

interface ChatWindowProps {
  selectedBot: ReligiousBot;
  selectedChat: ChatDetails | null;
  store: ChatStore;
  /** Which unsent new chat is shown while no saved chat is selected. */
  draftId: string;
  onToggleSidebar: () => void;
  onLogout: () => void;
  /** A message may or may not have reached the server; refresh what depends on it. */
  onSendFailed: () => void;
  sidebarOpen: boolean;
  isMobile: boolean;
  onRequireAddCredits: () => void;
  /** Remaining credits, shown next to the input. Undefined hides the indicator. */
  credits?: number;
}

const LOW_CREDITS = 2;
// Same limit as the backend.
const MAX_MESSAGE_LENGTH = 4000;
// New text is followed only while the user is within this many pixels of the end.
const FOLLOW_DISTANCE_PX = 120;

export function ChatWindow({ selectedBot, selectedChat, store, draftId, onToggleSidebar, onLogout, isMobile, sidebarOpen, onSendFailed, onRequireAddCredits, credits }: ChatWindowProps) {
  const { t } = useTranslation();
  // What is typed in each chat's box, so text meant for one chat is never sitting in another's.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const following = useRef(true);

  const chatUuid = selectedChat?.uuid;
  const conversationId = chatUuid ? store.idFor(chatUuid) : draftId;
  const { messages, phase, loading, failed, uuid } = useSyncExternalStore(store.subscribe, () => store.get(conversationId));

  const isSending = phase === ReplyPhase.SENDING;
  const isReplying = phase === ReplyPhase.STREAMING || phase === ReplyPhase.POLLING;
  const busy = isSending || isReplying;
  const historyMissing = failed && messages.length === 0;
  // Sending before the saved messages arrive would show the chat without its history.
  const guideRemoved = !selectedBot._id;
  const canSend = !busy && !loading && !historyMissing && !guideRemoved;
  const inputValue = typed[conversationId] ?? '';
  const lastMessage = messages[messages.length - 1];
  const liveReply = isReplying && lastMessage?.role === MessageRole.ASSISTANT ? lastMessage : undefined;
  const showDots = isSending || (isReplying && !liveReply?.text);

  // Keyed on the uuid, not the chat object: renaming a chat must not reload it.
  useEffect(() => {
    if (chatUuid) void store.open(chatUuid);
  }, [store, chatUuid]);

  // Every chat opens at its newest message.
  useEffect(() => {
    following.current = true;
    messagesEndRef.current?.scrollIntoView({ block: 'end' });
  }, [conversationId]);

  // Follows the reply as it grows, unless the user has scrolled up to read something.
  useEffect(() => {
    if (!contentRef.current) return;
    const observer = new ResizeObserver(() => {
      if (following.current) messagesEndRef.current?.scrollIntoView({ block: 'end' });
    });
    observer.observe(contentRef.current);
    return () => observer.disconnect();
  }, []);

  const handleScroll = (e: React.UIEvent) => {
    const el = e.target as HTMLElement;
    following.current = el.scrollHeight - el.scrollTop - el.clientHeight < FOLLOW_DISTANCE_PX;
  };

  const sendText = async (text: string, clearInput: boolean) => {
    if (text.trim() === '' || !canSend) return;
    following.current = true;
    try {
      await store.send(conversationId, selectedBot._id, text);
      // Only clear what was sent, in the box it was sent from.
      if (clearInput) setTyped((all) => (all[conversationId] === text ? { ...all, [conversationId]: '' } : all));
    } catch (error) {
      if (error instanceof InsufficientCreditsError) {
        onRequireAddCredits();
        return;
      }
      if (error instanceof RegionUnavailableError) {
        toast.error(t('chat.regionUnavailable'));
        return;
      }
      Sentry.captureException(error, { extra: { chat: uuid, bot: selectedBot._id } });
      console.error('Error sending message:', error);
      // The typed text stays in the input. It is never resent automatically: that could charge twice.
      toast.error(t('chat.sendFailed', { defaultValue: "Your message couldn't be sent. Please try again." }));
      onSendFailed();
      if (uuid) void store.open(uuid);
    }
  };

  const handleSendMessage = () => sendText(inputValue, true);

  // "Try again" on a failed reply: send the user's last message once more.
  const handleRetry = () => {
    const lastUserMessage = [...messages].reverse().find((m) => m.role === MessageRole.USER);
    if (lastUserMessage) void sendText(lastUserMessage.text, false);
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };


  // Disabling the input while a reply loads drops its focus; give it back when the reply is done.
  // Skipped on mobile so the on-screen keyboard doesn't pop up by itself.
  useEffect(() => {
    if (!busy && !isMobile) inputRef.current?.focus();
  }, [busy, isMobile]);

  return (
    <div className="flex flex-col h-[100dvh] max-h-[100dvh] overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-border bg-card flex items-center justify-between h-[72px] flex-shrink-0">
        <div className="flex items-center space-x-3 min-w-0 flex-1">
          {isMobile && <Button
            variant="ghost"
            size="icon"
            onClick={() => onToggleSidebar()}
            aria-label={sidebarOpen ? t('chat.closeMenu', { defaultValue: 'Close menu' }) : t('chat.openMenu', { defaultValue: 'Open menu' })}
            className="w-10 h-10 touch-manipulation flex-shrink-0"
          >
            {sidebarOpen ? <ArrowLeft className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </Button>}
          <span className="text-2xl flex-shrink-0" title={selectedBot.greeting}>{selectedBot.avatar}</span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold truncate text-base" title={selectedBot.greeting}>{selectedBot.name}</h2>
            <p className="text-sm text-muted-foreground truncate">{selectedBot.description}</p>
          </div>
        </div>
        <div className="flex items-center space-x-2 flex-shrink-0">
          {/* <div className="hidden sm:flex items-center text-xs text-muted-foreground bg-muted px-2 py-1 rounded-md">
            <Sparkles className="w-3 h-3 mr-1" />
            AI Assistant
          </div> */}
          {/* <Button variant="ghost" size="icon" className="w-10 h-10 touch-manipulation">
            <MoreVertical className="w-4 h-4" />
          </Button> */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="w-10 h-10 touch-manipulation" aria-label={t('chat.moreOptions', { defaultValue: 'More options' })}>
                <MoreVertical className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem variant="destructive" onSelect={onLogout}>
                <LogOut className="w-4 h-4" /> {t('common.logout')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 overflow-y-auto w-full" onScrollCapture={handleScroll}>
        <div ref={contentRef} className="p-4 space-y-4 pb-4">
          {messages.length === 0 && loading && (
            <div className="flex items-center justify-center min-h-[300px]" role="status" aria-label={t('common.loading')}>
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
          )}

          {historyMissing && !loading && (
            <div className="flex flex-col items-center justify-center gap-4 min-h-[300px] text-center" role="alert">
              <p className="text-muted-foreground">{t('chat.chatLoadFailed')}</p>
              <Button onClick={() => chatUuid && void store.open(chatUuid)}>{t('chat.retry')}</Button>
            </div>
          )}

          {messages.length === 0 && !busy && !loading && !failed && (
            <div className="flex items-center justify-center h-full min-h-[300px]">
              <div className="text-center max-w-md">
                <div className="text-6xl mb-4">{selectedBot.avatar}</div>
                <h3 className="text-xl font-semibold mb-2">{selectedBot.name}</h3>
                <p className="text-muted-foreground mb-4">{selectedBot.greeting}</p>
              </div>
            </div>
          )}

          {/* Keyed so that opening another chat never animates one message into another. */}
          <MessageList
            key={conversationId}
            messages={messages}
            selectedBot={selectedBot}
            liveMessageId={liveReply?._id}
            sending={isSending}
            onRetry={busy || guideRemoved ? undefined : handleRetry}
          />

          {showDots && (
            <div className="flex justify-start" role="status" aria-label={t('chat.replying', { name: selectedBot.name, defaultValue: '{{name}} is replying' })}>
              <div className="flex space-x-3 max-w-[85%] sm:max-w-[80%]">
                <Avatar className="w-8 h-8 flex-shrink-0">
                  <AvatarFallback className="text-lg">
                    {selectedBot.avatar}
                  </AvatarFallback>
                </Avatar>
                <div className="bg-muted text-foreground px-4 py-3 rounded-2xl">
                  <div className="flex space-x-1">
                    <div className="w-2 h-2 bg-current rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-current rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                    <div className="w-2 h-2 bg-current rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                  </div>
                </div>
              </div>
            </div>
          )}


          <div ref={messagesEndRef} />
        </div>
      </ScrollArea>

      {/* Input */}
      <div className="border-t border-border bg-card flex-shrink-0 w-full">
        <div className="p-4 w-full max-w-full">
          <div className="flex w-full gap-2">
          <Input
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setTyped((all) => ({ ...all, [conversationId]: e.target.value }))}
            onKeyPress={handleKeyPress}
            maxLength={MAX_MESSAGE_LENGTH}
            placeholder={t('chat.placeholder', { name: selectedBot.name })}
            className="flex-1 min-w-0 h-12 text-base touch-manipulation text-base-input"
            inputMode="text"
            enterKeyHint="send"
            style={{ WebkitUserSelect: 'text' }}
            onTouchStart={(e) => e.stopPropagation()}
            disabled={busy || guideRemoved}
            aria-label={t('chat.placeholder', { name: selectedBot.name })}
          />
          <Button
            onClick={handleSendMessage}
            disabled={!inputValue.trim() || !canSend}
            className="h-12 w-12 p-0 flex-shrink-0 touch-manipulation"
            aria-label={t('chat.send', { defaultValue: 'Send message' })}
          >
            <Send className="w-4 h-4" />
          </Button>
          </div>
          {credits !== undefined && (
            <div className="flex items-center justify-between gap-2 mt-3 text-xs">
              <span className={`inline-flex items-center gap-1 ${credits <= LOW_CREDITS ? 'text-destructive font-medium' : 'text-muted-foreground'}`}>
                <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                {t('chat.creditsLeft', { count: credits, defaultValue: '{{count}} credits left' })}
                {credits <= LOW_CREDITS && credits > 0 && ` · ${t('chat.creditsLow', { defaultValue: 'running low' })}`}
              </span>
              {credits <= LOW_CREDITS && (
                <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={onRequireAddCredits}>
                  {t('profile.addCredits')}
                </Button>
              )}
            </div>
          )}
          <p className="text-xs text-muted-foreground mt-3 text-center">
            {t('chat.disclaimer')}
          </p>
        </div>
      </div>
    </div>
  );
}

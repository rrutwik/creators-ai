import { memo, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import { RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ChatMessage } from "../../../types/interfaces";
import { MessageRole, MessageType } from "../../../types/interfaces";
import { Avatar, AvatarFallback } from "../../../components/ui/avatar";
import { Button } from "../../../components/ui/button";
import { useSmoothText } from "../useSmoothText";

interface MessageListProps {
    messages: ChatMessage[];
    selectedBot: { avatar: string };
    /** The reply being written right now, if any. */
    liveMessageId?: string;
    /** The user has just sent a message, so the reply before it stops typing and shows in full. */
    sending: boolean;
    /** Called by the Retry button on the newest failed reply. */
    onRetry?: () => void;
}

// Replies from the model use Markdown (lists, bold, headings). react-markdown does not render raw HTML, so this is safe.
const markdownComponents: Components = {
    p: ({ children }) => <p className="mb-3 last:mb-0 break-words">{children}</p>,
    ul: ({ children }) => <ul className="list-disc pl-5 mb-3 last:mb-0 space-y-1">{children}</ul>,
    ol: ({ children }) => <ol className="list-decimal pl-5 mb-3 last:mb-0 space-y-1">{children}</ol>,
    h1: ({ children }) => <h3 className="text-lg font-semibold mb-2 mt-1">{children}</h3>,
    h2: ({ children }) => <h3 className="text-base font-semibold mb-2 mt-1">{children}</h3>,
    h3: ({ children }) => <h4 className="text-base font-semibold mb-2 mt-1">{children}</h4>,
    blockquote: ({ children }) => (
        <blockquote className="border-l-2 border-border pl-3 italic text-muted-foreground mb-3 last:mb-0">{children}</blockquote>
    ),
    a: ({ children, href }) => (
        <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            {children}
        </a>
    ),
    code: ({ children }) => <code className="rounded bg-background/60 px-1 py-0.5 text-[0.9em]">{children}</code>,
    // Code blocks scroll sideways inside the bubble instead of widening it.
    pre: ({ children }) => <pre className="overflow-x-auto mb-3 last:mb-0">{children}</pre>,
};

const FIVE_MINUTES = 5 * 60 * 1000;

function formatTime(value: string) {
    return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

interface MessageBubbleProps {
    message: ChatMessage;
    avatar: string;
    showTime: boolean;
    live: boolean;
    /** Skip the rest of the typing effect. */
    finish: boolean;
    onRetry?: () => void;
}

// Memoised so that a streaming reply does not re-render every earlier message on each frame.
const MessageBubble = memo(function MessageBubble({ message, avatar, showTime, live, finish, onRetry }: MessageBubbleProps) {
    const { t } = useTranslation();
    const isUser = message.role == MessageRole.USER;
    const isError = message.type === MessageType.ERROR;
    const text = useSmoothText(message.text, finish);
    const [arrivedLive] = useState(live);

    return (
        <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
            <div className={`flex space-x-3 max-w-[85%] sm:max-w-[80%] ${isUser ? "flex-row-reverse space-x-reverse" : ""}`}>
                {!isUser && (
                    <Avatar className="w-8 h-8 flex-shrink-0" aria-hidden="true">
                        <AvatarFallback className="text-lg">{avatar}</AvatarFallback>
                    </Avatar>
                )}
                <div
                    className={`px-4 py-3 rounded-2xl min-w-0 ${
                        isUser
                            ? "bg-primary text-primary-foreground"
                            : isError
                              ? "bg-destructive/10 text-foreground border border-destructive/30"
                              : "bg-muted text-foreground"
                    }`}
                >
                    {isUser ? (
                        <p className="whitespace-pre-wrap break-words">{message.text}</p>
                    ) : (
                        // A reply that streamed in is hidden from screen readers while it grows...
                        <div className="break-words" aria-hidden={arrivedLive || undefined}>
                            <ReactMarkdown components={markdownComponents}>{text}</ReactMarkdown>
                        </div>
                    )}
                    {/* ...and announced once, complete, when it is done. */}
                    {arrivedLive && !live && <span className="sr-only">{message.text}</span>}
                    {isError && onRetry && (
                        <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
                            <RotateCcw className="w-4 h-4" aria-hidden="true" />
                            {t("chat.retry", { defaultValue: "Try again" })}
                        </Button>
                    )}
                    {showTime && (
                        <p className={`text-xs mt-2 ${isUser ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                            {formatTime(message.updatedAt)}
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
});

export function MessageList({ messages, selectedBot, liveMessageId, sending, onRetry }: MessageListProps) {
    const { t } = useTranslation();
    // A reply with no text yet is shown as the typing dots in ChatWindow, not as an empty bubble.
    const visible = messages.filter((m) => m.text !== "");
    // Retry resends the latest question, so it is only offered while the failure is the latest message.
    const newest = visible[visible.length - 1];
    const retryable = newest?.type === MessageType.ERROR ? newest : undefined;

    return (
        // role="log" + aria-live: screen readers announce new replies without re-reading the whole chat
        <div className="space-y-4" role="log" aria-live="polite" aria-relevant="additions text" aria-label={t("chat.messagesLabel", { defaultValue: "Conversation" })}>
            {visible.map((message, index) => {
                const next = visible[index + 1];
                // Show the time only at the end of a run of messages from one sender, or after a pause,
                // instead of repeating it on every bubble.
                const showTime =
                    message._id !== liveMessageId &&
                    (!next ||
                        next.role !== message.role ||
                        new Date(next.updatedAt).getTime() - new Date(message.updatedAt).getTime() > FIVE_MINUTES);

                return (
                    <MessageBubble
                        key={message._id}
                        message={message}
                        avatar={selectedBot.avatar}
                        showTime={showTime}
                        live={message._id === liveMessageId}
                        finish={sending || !!next}
                        onRetry={message === retryable ? onRetry : undefined}
                    />
                );
            })}
        </div>
    );
}

import { useState, useEffect, useRef, memo } from 'react';
import { Sidebar } from '../../../components/layout/Sidebar';
import { ChatWindow } from './ChatWindow';
import { ProfileModal } from '../../auth/components/ProfileModal';
import { SettingsModal } from '../../settings/components/SettingsModal';
import { AddCreditsModal } from '../../settings/components/AddCreditsModal';
import { getAvailableBots, getPastChats, getUserDetails, renameChat, deleteChat } from '../../../services/api';
import { ChatStore, type ChatStoreEvents } from '../chatStore';
import type { ChatDetails, ReligiousBot, User } from '../../../types/interfaces';
import { useTranslation } from 'react-i18next';
import type { THEME_MODES } from '../../../utils/consts';
import * as Sentry from "../../../lib/sentry";
import { toast } from 'sonner';
import { Button } from '../../../components/ui/button';
import { Menu } from 'lucide-react';

// History is loaded one page at a time (it used to ask for 10,000 chats on every open).
const HISTORY_PAGE_SIZE = 30;

// Temporary id of a new chat, until the server gives it a uuid. A counter, because crypto.randomUUID
// does not exist on pages served over plain HTTP (testing from a phone on the local network).
let draftCount = 0;
const newDraftId = () => `draft-${++draftCount}`;

interface ChatInterfaceProps {
  user: User | null;
  theme: THEME_MODES;
  setTheme: (theme: THEME_MODES) => void;
  onLogout: () => void;
  onAccountDeleted: () => void;
  onUserUpdated?: (user: User) => void;
}

const ChatInterface = memo(function ChatInterface({ user, onLogout, onAccountDeleted, onUserUpdated, theme, setTheme }: ChatInterfaceProps) {
  const { t } = useTranslation();
  const [religiousBots, setReligiousBots] = useState<ReligiousBot[]>([]);
  const [selectedBot, setSelectedBot] = useState<ReligiousBot | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [selectedChat, setSelectedChat] = useState<ChatDetails | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatDetails[]>([]);
  const [loadingChatHistory, setLoadingChatHistory] = useState(true);
  const [showAddCredits, setShowAddCredits] = useState(false);
  const scrollYRef = useRef(0);

  useEffect(() => {
    const checkIfMobile = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (mobile) {
        setSidebarOpen(false);
      }
    };

    checkIfMobile();
    window.addEventListener('resize', checkIfMobile);
    return () => window.removeEventListener('resize', checkIfMobile);
  }, []);

  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);

  // Guides and history load together. If either fails the user gets an error with a Retry button
  // instead of an endless spinner.
  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    const loadInitialData = async () => {
      try {
        const [bots, history] = await Promise.all([
          getAvailableBots(),
          getPastChats(0, HISTORY_PAGE_SIZE),
        ]);
        if (cancelled) return;
        setReligiousBots(bots.records);
        setChatHistory(history.data);
        setHistoryTotal(history.total);
        setLoadingChatHistory(false);
      } catch (error) {
        if (cancelled) return;
        Sentry.captureException(error);
        console.error('Failed to load guides or chat history:', error);
        setLoadError(true);
      }
    };
    loadInitialData();
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  const handleLoadMoreHistory = async () => {
    setLoadingMoreHistory(true);
    try {
      const page = await getPastChats(chatHistory.length, HISTORY_PAGE_SIZE);
      setChatHistory((prev) => [...prev, ...page.data.filter((c) => !prev.some((p) => p.uuid === c.uuid))]);
      setHistoryTotal(page.total);
    } catch (error) {
      Sentry.captureException(error);
      toast.error(t('chat.historyLoadFailed', { defaultValue: "Couldn't load more chats. Please try again." }));
    } finally {
      setLoadingMoreHistory(false);
    }
  };

  // Re-read the user's credits (they drop when a message is sent and come back if the reply fails).
  const refreshCredits = async () => {
    try {
      const fresh = await getUserDetails(true);
      onUserUpdated?.(fresh);
    } catch (error) {
      console.error('Failed to refresh credits:', error);
    }
  };

  const [draftId, setDraftId] = useState(newDraftId);

  // Leaves the selected chat for an empty new one.
  const startDraft = () => {
    setSelectedChat(null);
    setDraftId(newDraftId());
  };

  // The store calls these long after the render that sent the message, so it reads them through a ref.
  const storeEvents = useRef<ChatStoreEvents>(null!);
  storeEvents.current = {
    onAccepted: (conversationId, chat, botId) => {
      const bot = religiousBots.find((b) => b._id === botId);
      if (!bot) return;
      const details: ChatDetails = { _id: chat._id, uuid: chat.uuid, name: chat.name, chatbot_id: bot, updatedAt: new Date().toISOString() };
      if (chatHistory.some((c) => c.uuid === chat.uuid)) {
        setChatHistory((prev) => prev.map((c) => (c.uuid === chat.uuid ? { ...c, updatedAt: details.updatedAt } : c)));
      } else {
        setChatHistory((prev) => [details, ...prev]);
        setHistoryTotal((total) => total + 1);
      }
      // Move to the new chat only if the user is still looking at it.
      if (conversationId === draftId) setSelectedChat((prev) => prev ?? details);
    },
    onTitle: (uuid, name) => {
      setChatHistory((prev) => prev.map((c) => (c.uuid === uuid ? { ...c, name } : c)));
      setSelectedChat((prev) => (prev?.uuid === uuid ? { ...prev, name } : prev));
    },
    onCredits: (credits) => {
      if (user) onUserUpdated?.({ ...user, credits });
    },
    // A polled reply carries no balance (it may have been refunded), so read it.
    onSettled: () => void refreshCredits(),
    onReplyLost: () => toast.error(t('chat.replyFailed', { defaultValue: "We couldn't get a reply. Please try again." })),
  };

  const [chatStore] = useState(() => new ChatStore(() => storeEvents.current));
  useEffect(() => () => chatStore.dispose(), [chatStore]);

  const handleSendFailed = async () => {
    void refreshCredits();
    try {
      const page = await getPastChats(0, HISTORY_PAGE_SIZE);
      // Merged, not replaced: older pages loaded with "load more" stay in the list.
      setChatHistory((prev) => [...page.data, ...prev.filter((c) => !page.data.some((p) => p.uuid === c.uuid))]);
      setHistoryTotal(page.total);
    } catch (error) {
      console.error('Failed to refresh chat history:', error);
    }
  };

  const handleNewChat = () => {
    startDraft();
    setSidebarOpen(false);
  };

  const handleRenameChat = async (chat: ChatDetails, name: string) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === chat.name) return;
    try {
      await renameChat(chat.uuid, trimmed);
      setChatHistory((prev) => prev.map((c) => (c.uuid === chat.uuid ? { ...c, name: trimmed } : c)));
      setSelectedChat((prev) => (prev?.uuid === chat.uuid ? { ...prev, name: trimmed } : prev));
    } catch (error) {
      Sentry.captureException(error);
      toast.error(t('chat.renameFailed', { defaultValue: "Couldn't rename the chat. Please try again." }));
    }
  };

  const handleDeleteChat = async (chat: ChatDetails) => {
    try {
      await deleteChat(chat.uuid);
      setChatHistory((prev) => prev.filter((c) => c.uuid !== chat.uuid));
      setHistoryTotal((total) => Math.max(0, total - 1));
      if (selectedChat?.uuid === chat.uuid) startDraft();
    } catch (error) {
      Sentry.captureException(error);
      toast.error(t('chat.deleteFailed', { defaultValue: "Couldn't delete the chat. Please try again." }));
    }
  };

  const handleToggleSidebar = () => {
    setSidebarOpen(!sidebarOpen);
  };

  const handleCloseSidebar = () => {
    setSidebarOpen(false);
  };

  const handleSelectChat = (chat: ChatDetails) => {
    const bot = religiousBots.find((b) => b._id === chat.chatbot_id?._id);
    // A chat whose guide was removed can still be read; the empty id stops new messages.
    setSelectedBot(bot ?? { _id: '', name: t('chat.guideRemoved'), description: '', avatar: '🙏' });
    setSelectedChat(chat);
  };

  // Escape closes the mobile sidebar, like any other overlay.
  useEffect(() => {
    if (!isMobile || !sidebarOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      // A menu or dialog opened from the sidebar handles its own Escape first.
      if (event.key === 'Escape' && !event.defaultPrevented) setSidebarOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isMobile, sidebarOpen]);

  const handleBotSelect = (bot: ReligiousBot) => {
    setSelectedBot(bot);
    startDraft();
    setSidebarOpen(false);
  };

  useEffect(() => {
    const body = document.body;
    if (isMobile && sidebarOpen) {
      // Save current scroll position and lock body
      scrollYRef.current = window.scrollY || window.pageYOffset || 0;
      body.style.position = 'fixed';
      body.style.top = `-${scrollYRef.current}px`;
      body.style.left = '0';
      body.style.right = '0';
      body.style.width = '100%';
      body.style.overflow = 'hidden';
    } else {
      // Restore body scroll
      if (body.style.position === 'fixed') {
        body.style.position = '';
        body.style.top = '';
        body.style.left = '';
        body.style.right = '';
        body.style.width = '';
        body.style.overflow = '';
        window.scrollTo(0, scrollYRef.current || 0);
      }
    }

    return () => {
      if (body.style.position === 'fixed') {
        body.style.position = '';
        body.style.top = '';
        body.style.left = '';
        body.style.right = '';
        body.style.width = '';
        body.style.overflow = '';
        window.scrollTo(0, scrollYRef.current || 0);
      }
    };
  }, [isMobile, sidebarOpen]);

  if (loadError) {
    return (
      <div className="flex h-dvh bg-background relative">
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="text-center max-w-sm" role="alert">
            <div className="text-5xl mb-4" aria-hidden="true">🙏</div>
            <h2 className="text-xl font-semibold mb-2">{t('chat.loadFailedTitle', { defaultValue: "We couldn't load your guides" })}</h2>
            <p className="text-muted-foreground mb-6">
              {t('chat.loadFailedBody', { defaultValue: 'Please check your connection and try again.' })}
            </p>
            <Button onClick={() => { setLoadingChatHistory(true); setLoadAttempt((n) => n + 1); }}>
              {t('chat.retry', { defaultValue: 'Try again' })}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // No spinner for an empty guide list: it would spin forever.
  if (loadingChatHistory) {
    return (
      <div className="flex h-dvh bg-background relative">
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center" role="status">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-muted-foreground">{t('chat.loadingGuides')}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh bg-background relative">
      {/* Mobile Overlay */}
      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40"
          onClick={handleCloseSidebar}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <div className={`
        ${isMobile ? 'fixed z-50' : 'relative'} 
        ${isMobile && !sidebarOpen ? '-translate-x-full invisible' : 'translate-x-0'}
        transition-[transform,translate,visibility] duration-300 ease-in-out
        ${isMobile ? 'h-full' : 'h-dvh'}
      `}>
        <Sidebar
          user={user}
          selectedBot={selectedBot}
          selectedChat={selectedChat}
          religiousBots={religiousBots}
          chatHistory={chatHistory}
          onSelectBot={(bot) => {
            setSelectedBot(bot);
            startDraft();
            handleCloseSidebar();
          }}
          onShowProfile={() => {
            setShowProfile(true);
            handleCloseSidebar();
          }}
          onShowSettings={() => {
            setShowSettings(true);
            handleCloseSidebar();
          }}
          onSelectChat={(chat) => {
            handleSelectChat(chat);
            handleCloseSidebar();
          }}
          onShowAddCredits={() => {
            setShowAddCredits(true);
            handleCloseSidebar();
          }}
          onLogout={onLogout}
          collapsed={true}
          onToggleCollapse={handleCloseSidebar}
          isMobile={isMobile}
          onNewChat={handleNewChat}
          onRenameChat={handleRenameChat}
          onDeleteChat={handleDeleteChat}
          hasMoreHistory={chatHistory.length < historyTotal}
          loadingMoreHistory={loadingMoreHistory}
          onLoadMoreHistory={handleLoadMoreHistory}
        />
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 h-dvh">
        {selectedBot ? (
          <ChatWindow
            credits={user?.credits}
            selectedBot={selectedBot}
            selectedChat={selectedChat}
            store={chatStore}
            draftId={draftId}
            onToggleSidebar={handleToggleSidebar}
            onLogout={onLogout}
            isMobile={isMobile}
            sidebarOpen={sidebarOpen}
            onSendFailed={handleSendFailed}
            onRequireAddCredits={() => user && setShowAddCredits(true)}
          />
        ) : (
          // Centred with m-auto on the child: items-center would cut off the top of a list taller than the screen.
          <div className="flex-1 overflow-y-auto flex p-6 pt-16 md:p-8 relative">
            {isMobile && (
              <Button
                variant="ghost"
                size="icon"
                className="absolute top-3 left-3 w-10 h-10 touch-manipulation"
                onClick={handleToggleSidebar}
                aria-label={t('chat.openMenu', { defaultValue: 'Open menu' })}
              >
                <Menu className="w-5 h-5" />
              </Button>
            )}
            <div className="m-auto text-center w-full max-w-2xl">
              <div className="text-6xl mb-4" aria-hidden="true">🙏</div>
              <h2 className="text-2xl font-semibold mb-2">{t('chat.welcomeTitle')}</h2>
              <p className="text-muted-foreground mb-6">{t('chat.welcomeBody')}</p>
              {/* Guides as cards: one tap to start, instead of "choose a guide from the left" */}
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                {religiousBots.map((bot) => (
                  <li key={bot._id}>
                    <button
                      onClick={() => handleBotSelect(bot)}
                      className="w-full flex items-center gap-3 p-4 rounded-xl border border-border bg-card hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring transition-colors touch-manipulation"
                    >
                      <span className="text-3xl flex-shrink-0" aria-hidden="true">{bot.avatar}</span>
                      <span className="min-w-0">
                        <span className="block font-medium truncate">{bot.name}</span>
                        <span className="block text-sm text-muted-foreground line-clamp-2">{bot.description}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      {showProfile && (
        <ProfileModal
          user={user}
          onClose={() => setShowProfile(false)}
          onUserUpdated={onUserUpdated}
        />
      )}

      {showSettings && (
        <SettingsModal
          theme={theme}
          setTheme={setTheme}
          onClose={() => setShowSettings(false)}
          onAccountDeleted={onAccountDeleted}
        />
      )}

      {showAddCredits && user && (
        <AddCreditsModal
          user={user}
          open={showAddCredits}
          onClose={() => setShowAddCredits(false)}
        />
      )}
    </div>
  );
});

export default ChatInterface;
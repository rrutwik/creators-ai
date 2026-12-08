import { useState, useEffect, useRef, useCallback, lazy } from "react";
import type { ReactNode } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Outlet,
} from "react-router-dom";
import { LoginPage } from "./features/auth/components/LoginPage";
import { Toaster } from "./components/ui/sonner";
import { Button } from "./components/ui/button";
import { clearSession, getAccessToken, getRefreshToken, getUserDetails, logout, SessionExpiredError, updateProfile } from "./services/api";
import type { User } from "./types/interfaces";
import { useTranslation } from "react-i18next";
import i18n, { setLanguage } from "./i18n";
import type { THEME_MODES } from "./utils/consts";
import { LanguageSwitcher } from "./components/hooks/LanguageSwitcher";
import {
  initGA,
  setUser as setAnalyticsUser,
  trackLogin,
  clearUser,
  trackThemeChange,
  trackLanguageChange,
  trackLogout as trackLogoutEvent,
} from "./lib/analytics";
import { LazyLoadComponent } from "./components/lazy/LazyLoadComponent";
import { InstallPrompt } from "./components/hooks/InstallPrompt";
import * as Sentry from "./lib/sentry";
import { LandingPage } from "./features/landing/LandingPage";
import { NotFoundPage } from "./features/misc/NotFoundPage";
import { GuidePage } from "./features/guides/GuidePage";
import { SEO } from "./components/SEO";

// Route-level code splitting: the landing page no longer ships the chat and admin bundles.
const ChatInterface = lazy(() => import("./features/chat/components/ChatInterface"));
const AdminChatBot = lazy(() => import("./features/admin/AdminChatBot"));

const trackUser = (user: User) =>
  setAnalyticsUser({ id: user._id, language: user.language, credits: user.credits });

export default function App() {
  const { t } = useTranslation();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [user, setUser] = useState<User | null>(null);
  // The server could not be asked who this is. The sign-in is kept and the user may try again.
  const [authFailed, setAuthFailed] = useState(false);
  const hasCheckedAuth = useRef(false);
  const [theme, setTheme] = useState<THEME_MODES>(() => {
    const saved = localStorage.getItem("theme");
    if (saved === "light" || saved === "dark") return saved as THEME_MODES;
    const prefersDark =
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    return prefersDark ? "dark" : "light";
  });

  useEffect(() => {
    initGA();
    i18n.on("languageChanged", trackLanguageChange);
    return () => i18n.off("languageChanged", trackLanguageChange);
  }, []);

  const checkAuth = useCallback(async () => {
    setAuthFailed(false);
    if (!getAccessToken() && !getRefreshToken()) {
      setIsAuthenticated(false);
      return;
    }
    try {
      const userData = await getUserDetails(true);
      setUser(userData);
      if (userData.language) setLanguage(userData.language);
      // GA4: set user for restored sessions
      trackUser(userData);
      setIsAuthenticated(true);
    } catch (error) {
      if (error instanceof SessionExpiredError) {
        setIsAuthenticated(false);
        return;
      }
      console.error("Could not check the sign-in:", error);
      setAuthFailed(true);
    }
  }, []);

  useEffect(() => {
    if (hasCheckedAuth.current) return;
    hasCheckedAuth.current = true;
    void checkAuth();
  }, [checkAuth]);

  // Apply theme to <html> and persist
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("theme", theme);
  }, [theme]);

  const changeTheme = useCallback((next: THEME_MODES) => {
    setTheme(next);
    trackThemeChange(next);
  }, []);

  const handleLogin = useCallback((userData: User) => {
    try {
      if (!userData) return;
      setUser(userData);
      if (userData.language) setLanguage(userData.language);
      else void updateProfile({ language: i18n.language });

      setIsAuthenticated(true);

      // GA4: login event + set user
      trackUser(userData);
      trackLogin("google");
    } catch (error) {
      Sentry.captureException(error);
      console.error("Login error:", error);
    }
  }, []);

  // Forgets the signed-in user here; the server side is already done.
  const endSession = useCallback(() => {
    clearSession();
    setUser(null);
    setIsAuthenticated(false);
    clearUser();
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await logout();
    } catch (error) {
      console.error("Logout error:", error);
    } finally {
      endSession();
      // GA4: track logout
      trackLogoutEvent();
    }
  }, [endSession]);

  // NOTE: the route guards and the page body below are plain functions that return elements, not components
  // declared inside App. A component declared inside App gets a new identity on every render, which made React
  // remount the whole tree (and reset the open chat) whenever the theme, language or credits changed.

  // Loading screen for the authentication check
  const loadingScreen = (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center" role="status">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
        <p className="text-muted-foreground">{t("common.loading")}</p>
      </div>
    </div>
  );

  const authFailedScreen = (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="text-center max-w-sm" role="alert">
        <h1 className="text-xl font-semibold mb-2">{t("errors.offlineTitle")}</h1>
        <p className="text-muted-foreground mb-6">{t("chat.loadFailedBody")}</p>
        <Button onClick={() => void checkAuth()}>{t("chat.retry")}</Button>
      </div>
    </div>
  );

  // Guard for authenticated routes
  const guardProtected = (children: ReactNode): ReactNode => {
    if (authFailed) return authFailedScreen;
    if (isAuthenticated === null) return loadingScreen;
    if (!isAuthenticated) return <Navigate to="/login" replace />;
    return <>{children}</>;
  };

  // Guard for admin-only routes, inside the protected ones
  const guardAdmin = (children: ReactNode): ReactNode =>
    user?.is_admin ? <>{children}</> : <Navigate to="/chat" replace />;

  const renderAppContent = () => (
    <div className="min-h-screen bg-background">
      <InstallPrompt />
      <Routes>
        {/* Public routes */}
        <Route
          path="/"
          element={
            <LandingPage
              user={user}
              onLogout={handleLogout}
              theme={theme}
              setTheme={changeTheme}
            />
          }
        />
        {/* Public guide pages. Not lazy on purpose: they are prerendered, and swapping the prerendered HTML for a
            loading skeleton would make the content flash away before the chunk arrives. */}
        <Route path="/guides/:slug" element={<GuidePage user={user} />} />
        <Route
          path="/login"
          element={
            isAuthenticated ? (
              <Navigate to="/chat" replace />
            ) : (
              <div className="min-h-screen bg-background">
                <SEO
                  title="Log in - CreatorsAI"
                  description="Log in to CreatorsAI to chat with AI spiritual guides."
                  path="/login"
                  noindex
                />
                <LanguageSwitcher />
                <LoginPage onLogin={handleLogin} />
              </div>
            )
          }
        />

        {/* Protected routes */}
        <Route
          element={guardProtected(
            <>
              <SEO
                title="Chat - CreatorsAI"
                description="Chat with your AI spiritual guide on CreatorsAI."
                path="/chat"
                noindex
              />
              <Outlet />
            </>
          )}
        >
          <Route
            path="/chat"
            element={
              <LazyLoadComponent
                component={ChatInterface}
                user={user}
                onLogout={handleLogout}
                onAccountDeleted={endSession}
                theme={theme}
                setTheme={changeTheme}
                onUserUpdated={setUser}
              />
            }
          />
          {/* Admin routes */}
          <Route element={guardAdmin(<Outlet />)}>
            <Route path="/admin/chatbot" element={
              <LazyLoadComponent component={AdminChatBot} />
            } />
          </Route>
        </Route>

        {/* Unknown URLs get a real (noindex) not-found page instead of a redirect to "/" */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <Toaster theme={theme} />
    </div>
  );

  // Wrap the app with Router at the root level
  return (
    <Router>
      {renderAppContent()}
    </Router>
  );
}

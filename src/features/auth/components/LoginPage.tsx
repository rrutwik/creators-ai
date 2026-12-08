import { Card, CardDescription, CardHeader, CardTitle } from '../../../components/ui/card';
import { GoogleOAuthProvider, type CredentialResponse } from '@react-oauth/google';
import { useState } from 'react';
import { getUserDetails, loginWithGoogle, setSession } from '../../../services/api';
import { PRIVACY_URL, TERMS_URL } from '../../../utils/consts';
import { GoogleLoginComponent } from './GoogleLogin';
import { useTranslation } from 'react-i18next';
import type { User } from '../../../types/interfaces';
import * as Sentry from "../../../lib/sentry";
import { toast } from 'sonner';

interface LoginPageProps {
  onLogin: (user: User) => void;
}

export function LoginPage({ onLogin }: LoginPageProps) {
  const { t, i18n } = useTranslation();
  const clientId = '201954194593-36t0nksh9jusg01k58et81ct27objt26.apps.googleusercontent.com';
  const [loginError, setLoginError] = useState<string | null>(null);
  const loginFailedMessage = t('login.failed');

  const handleLoginSuccess = async (response: CredentialResponse) => {
    setLoginError(null);
    try {
      const currentLanguage = i18n.language;
      const { data } = await loginWithGoogle({ ...response, language: currentLanguage });
      setSession(data.sessionToken, data.refreshToken);
      const user = await getUserDetails(true);
      onLogin(user);
    } catch (error) {
      // Not the error object: an axios error carries the request body, which holds the Google credential.
      const reason = error instanceof Error ? error.message : String(error);
      console.error('Login failed:', reason);
      setLoginError(loginFailedMessage);
      toast.error(loginFailedMessage);
      Sentry.captureException(new Error(`Login failed: ${reason}`));
    }
  };

  const handleLoginError = (error: unknown) => {
    console.error('Login failed:', error);
    setLoginError(loginFailedMessage);
    toast.error(loginFailedMessage);
    Sentry.captureEvent({
      message: 'Login failed',
      extra: {
        error,
      },
    });
  };

  return (
    <GoogleOAuthProvider clientId={clientId}>
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-4 text-center">
            <div className="mx-auto w-16 h-16 bg-primary text-primary-foreground rounded-full flex items-center justify-center">
              <span className="text-2xl">🙏</span>
            </div>
            <CardTitle className="text-2xl">{t('login.welcomeTitle')}</CardTitle>
            <CardDescription className="text-center">
              {t('login.welcomeDesc1')}
              <br />
              {t('login.welcomeDesc2')}
            </CardDescription>
          </CardHeader>
          {loginError && (
            <p role="alert" className="px-6 pb-2 text-center text-sm text-destructive">
              {loginError}
            </p>
          )}
          <GoogleLoginComponent handleLoginSuccess={handleLoginSuccess} handleLoginError={handleLoginError} />
          <p className="px-6 pb-6 flex justify-center gap-4 text-xs text-muted-foreground">
            <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">
              {t('landing.footer.privacy')}
            </a>
            <a href={TERMS_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">
              {t('landing.footer.terms')}
            </a>
          </p>
        </Card>
      </div>
    </GoogleOAuthProvider>
  );
}
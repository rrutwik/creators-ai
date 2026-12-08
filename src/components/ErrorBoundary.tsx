import { Component, type ReactNode } from 'react';
import i18n from '../i18n';
import * as Sentry from '../lib/sentry';
import { Button } from './ui/button';

// Without this a render error leaves a blank page.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    Sentry.captureException(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <div className="text-center max-w-sm" role="alert">
          <h1 className="text-xl font-semibold mb-2">{i18n.t('errors.title')}</h1>
          <p className="text-muted-foreground mb-6">{i18n.t('errors.body')}</p>
          <Button onClick={() => window.location.reload()}>{i18n.t('errors.reload')}</Button>
        </div>
      </div>
    );
  }
}

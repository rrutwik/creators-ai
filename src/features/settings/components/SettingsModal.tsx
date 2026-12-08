import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Moon, Sun, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../components/ui/alert-dialog';
import { Button, buttonVariants } from '../../../components/ui/button';
import { Label } from '../../../components/ui/label';
import { Switch } from '../../../components/ui/switch';
import { deleteAccount } from '../../../services/api';
import * as Sentry from '../../../lib/sentry';
import { type THEME_MODES } from '../../../utils/consts';

interface SettingsModalProps {
  onClose: () => void;
  theme: THEME_MODES;
  setTheme: (theme: THEME_MODES) => void;
  onAccountDeleted: () => void;
}

export function SettingsModal({ onClose, theme, setTheme, onAccountDeleted }: SettingsModalProps) {
  const { t } = useTranslation();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
      toast.success(t('settings.accountDeleted'));
      onAccountDeleted();
    } catch (error) {
      Sentry.captureException(error);
      toast.error(t('settings.deleteAccountFailed'));
      setDeleting(false);
    }
  };

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('common.settings')}</DialogTitle>
          <DialogDescription>{t('settings.description')}</DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-4 p-4 bg-muted rounded-lg">
          <div className="space-y-1 flex-1">
            <Label htmlFor="dark-mode" className="flex items-center gap-2">
              {theme === 'dark' ? <Moon className="w-4 h-4" aria-hidden="true" /> : <Sun className="w-4 h-4" aria-hidden="true" />}
              {t('settings.darkMode')}
            </Label>
            <p className="text-sm text-muted-foreground">{t('settings.darkModeDesc')}</p>
          </div>
          <Switch id="dark-mode" checked={theme === 'dark'} onCheckedChange={(checked) => setTheme(checked ? 'dark' : 'light')} />
        </div>

        <Button
          variant="ghost"
          className="h-11 touch-manipulation text-destructive"
          onClick={() => setConfirmingDelete(true)}
          disabled={deleting}
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
          {t('settings.deleteAccount')}
        </Button>

        <Button variant="outline" onClick={onClose} className="h-11 touch-manipulation">
          {t('common.close')}
        </Button>

        <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('settings.deleteAccountTitle')}</AlertDialogTitle>
              <AlertDialogDescription>{t('settings.deleteAccountDesc')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction className={buttonVariants({ variant: 'destructive' })} onClick={() => void handleDelete()}>
                {t('settings.deleteAccount')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

import { useTranslation } from 'react-i18next';
import { Moon, Sun } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Label } from '../../../components/ui/label';
import { Switch } from '../../../components/ui/switch';
import { type THEME_MODES } from '../../../utils/consts';

interface SettingsModalProps {
  onClose: () => void;
  theme: THEME_MODES;
  setTheme: (theme: THEME_MODES) => void;
}

export function SettingsModal({ onClose, theme, setTheme }: SettingsModalProps) {
  const { t } = useTranslation();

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

        <Button variant="outline" onClick={onClose} className="h-11 touch-manipulation">
          {t('common.close')}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

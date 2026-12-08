import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import type { User } from '../../../types/interfaces';
import { useTranslation } from 'react-i18next';
import { generateUpiUrl } from '../../../services';
import { QRCodeSVG } from 'qrcode.react';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

// On-screen size of the payment QR code.
const QR_SIZE_PX = 176;
// White border around the code, in QR modules; scanners need it, especially in the dark theme.
const QR_MARGIN_MODULES = 2;
// Payment limits and the amount filled in when the dialog opens, in rupees.
const MIN_RUPEES = 5;
const MAX_RUPEES = 2500;
const DEFAULT_RUPEES = 50;
const CREDITS_PER_RUPEE = 2;
// Where the money goes. Shown to the user, who may prefer to type or paste it in their UPI app.
const UPI_ID = 'rutwik2808-1@okaxis';

interface AddCreditsModalProps {
  user: User;
  open: boolean;
  onClose: () => void;
}

export function AddCreditsModal({ user, open, onClose }: AddCreditsModalProps) {
  const { t } = useTranslation();
  // Kept as typed: correcting it on every keystroke made amounts such as 100 impossible to enter.
  const [amountText, setAmountText] = useState(String(DEFAULT_RUPEES));
  const [confirmed, setConfirmed] = useState<boolean>(false);
  const rupeesToPay = Number(amountText);
  const amountValid = rupeesToPay >= MIN_RUPEES && rupeesToPay <= MAX_RUPEES;
  useEffect(() => {
    if (!open) {
      setConfirmed(false);
      setAmountText(String(DEFAULT_RUPEES));
    }
  }, [open]);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t('addCredits.copied'));
    } catch {
      toast.error(t('addCredits.copyFailed'));
    }
  };

  const creditsFromAmount = rupeesToPay * CREDITS_PER_RUPEE;
  const upiUrl = useMemo(() => {
    const note = `Add ${creditsFromAmount} credits - ${user.email}`;
    const amount = rupeesToPay;
    return generateUpiUrl(
      UPI_ID,
      'CreatorsAI',
      amount,
      note
    );
  }, [rupeesToPay, creditsFromAmount, user.email]);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('addCredits.title')}</DialogTitle>
          <DialogDescription>
            {t('addCredits.description')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">{t('addCredits.currentCredits')}</span>
            <span className="text-base font-medium">{user.credits ?? 0}</span>
          </div>

          <div className="space-y-2">
            <Label htmlFor="rupeesToPay">{t('addCredits.amountLabel')}</Label>
            <div className="flex flex-wrap gap-2 mb-2">
              {[50, 100, 500].map((amt) => (
                <div key={amt} className="flex-1 min-w-[80px]">
                  <Button
                    variant={rupeesToPay === amt ? 'default' : 'outline'}
                    type="button"
                    onClick={() => setAmountText(String(amt))}
                    className="w-full"
                    aria-pressed={rupeesToPay === amt}
                    disabled={confirmed}
                  >
                    ₹{amt}
                  </Button>
                  {amt === 100 && !confirmed && (
                    <div className="mt-1 text-center text-[10px] text-primary">
                      {t('addCredits.mostPopular')}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                id="rupeesToPay"
                type="number"
                inputMode="numeric"
                min={MIN_RUPEES}
                max={MAX_RUPEES}
                step={1}
                value={amountText}
                onChange={(e) => {
                  if (/^\d*$/.test(e.target.value)) setAmountText(e.target.value);
                }}
                onBlur={() => setAmountText(String(Math.min(MAX_RUPEES, Math.max(MIN_RUPEES, rupeesToPay))))}
                className="h-11"
                disabled={confirmed}
              />
              <div className="flex items-center px-3 rounded-md bg-muted text-sm whitespace-nowrap">
                {t('addCredits.creditsCount', { count: creditsFromAmount })}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('addCredits.rate')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('addCredits.creditMeaning')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('addCredits.minMax', { min: MIN_RUPEES, max: MAX_RUPEES })}
            </p>
            {!confirmed && (
              <div className="pt-1">
                <Button
                  className="h-11 w-full"
                  onClick={() => setConfirmed(true)}
                  disabled={!amountValid}
                >
                  {t('addCredits.generateQr')}
                </Button>
              </div>
            )}
          </div>

          {confirmed && (
            <div className="space-y-3">
              <Label>{t('addCredits.payViaUpi')}</Label>
              <div className="flex flex-col items-center gap-3">
                {/* Drawn in the browser: the link holds the user's email, so it is not sent to a QR service. */}
                <QRCodeSVG
                  value={upiUrl}
                  size={QR_SIZE_PX}
                  marginSize={QR_MARGIN_MODULES}
                  title={t('addCredits.qrTitle')}
                  className="rounded-md border"
                />
                <div className="flex gap-2 w-full">
                  <Button
                    className="flex-1 h-11"
                    onClick={() => window.open(upiUrl, '_blank')}
                  >
                    {t('addCredits.openUpiApp')}
                  </Button>
                  <Button
                    variant="outline"
                    className="flex-1 h-11"
                    onClick={() => void copy(upiUrl)}
                  >
                    {t('addCredits.copyLink')}
                  </Button>
                </div>
                <div className="flex items-center justify-between gap-2 w-full rounded-md bg-muted px-3 py-2">
                  <span className="min-w-0 text-sm">
                    <span className="block text-xs text-muted-foreground">{t('addCredits.upiId')}</span>
                    <span className="block break-all font-medium">{UPI_ID}</span>
                  </span>
                  <Button variant="ghost" size="icon" onClick={() => void copy(UPI_ID)} aria-label={t('addCredits.copyUpiId')}>
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
                <div className="text-xs text-muted-foreground text-center">
                  {t('addCredits.payingWillAdd', { amount: rupeesToPay, credits: creditsFromAmount, email: user.email })}
                </div>
              </div>
            </div>
          )}

          {/* One button: "Close" and "Done" side by side did the same thing. */}
          <Button variant="outline" className="w-full h-11" onClick={onClose}>
            {confirmed ? t('common.done') : t('common.close')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

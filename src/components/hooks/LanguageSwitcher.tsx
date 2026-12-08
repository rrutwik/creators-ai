import { useTranslation } from 'react-i18next';
import { setLanguage } from '../../i18n';
import { SUPPORTED_LANGUAGES } from '../../utils/consts';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();

  return (
    <select
      aria-label={t('profile.language')}
      className="fixed top-4 right-4 z-50 border bg-card text-card-foreground px-2 py-2 text-sm rounded-md shadow-sm"
      value={i18n.language}
      onChange={(e) => setLanguage(e.target.value)}
    >
      {SUPPORTED_LANGUAGES.map(l => (
        <option key={l.code} value={l.code}>{l.label}</option>
      ))}
    </select>
  );
}

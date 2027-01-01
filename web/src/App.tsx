import { useTranslation } from 'react-i18next';
import { toggleLanguage } from './i18n';

export const App = () => {
  const { t } = useTranslation();
  return (
    <main>
      <h1>{t('app.name')}</h1>
      <button onClick={() => void toggleLanguage()}>{t('app.switchLanguage')}</button>
    </main>
  );
};

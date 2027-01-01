import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { Button, ErrorNote } from '../components/ui';
import { toggleLanguage } from '../i18n';

export const Login = () => {
  const { t } = useTranslation();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  return (
    <div className="login">
      <div className="login-side">
        <img src="/favicon.svg" alt="" width={44} height={44} />
        <p className="login-name">{t('app.name')}</p>
        <p>{t('auth.tagline')}</p>
      </div>
      <form className="login-form" onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError(undefined);
        signIn(email, password).catch((err) => { setError(err); setBusy(false); });
      }}>
        <h1>{t('auth.title')}</h1>
        <div className="field"><label htmlFor="email">{t('auth.email')}</label><input id="email" type="email" dir="ltr" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="password">{t('auth.password')}</label><input id="password" type="password" dir="ltr" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        {error !== undefined && <ErrorNote error={error} />}
        <Button type="submit" variant="primary" disabled={busy}>{t('auth.submit')}</Button>
        <Button variant="ghost" onClick={() => void toggleLanguage()}>{t('app.switchLanguage')}</Button>
      </form>
    </div>
  );
};

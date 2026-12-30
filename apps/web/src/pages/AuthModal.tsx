import { useEffect, useRef, useState, type FormEvent } from 'react';
import { GOOGLE_LOGIN_URL } from '../api/client';
import { useRovingKeys } from '../components/ui/Segmented';
import { SteamModal } from '../components/ui/SteamModal';
import { useT, type StringKey } from '../i18n';
import { describeError, useAuthStore } from '../store/authStore';

type Tab = 'login' | 'register' | 'guest';

interface FieldProps {
  name: string;
  label: StringKey;
  type?: string;
  autoComplete?: string;
  minLength?: number;
  maxLength?: number;
}
function Field({ name, label, type = 'text', ...rest }: FieldProps) {
  const t = useT();
  return (
    <label className="block">
      <span className="form-label">{t(label)}</span>
      <input className="field" name={name} type={type} required data-testid={`auth-${name}`} {...rest} />
    </label>
  );
}

/** Google's own mark, in its own colors and proportions, as its branding rules ask. */
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden>
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export function AuthModal() {
  const prompt = useAuthStore((s) => s.prompt);
  return prompt && <AuthForm needsAccount={prompt.needsAccount} />;
}

const SUBMIT: Record<Tab, StringKey> = { login: 'auth.login', register: 'auth.register', guest: 'auth.guestStart' };

function AuthForm({ needsAccount }: { needsAccount: boolean }) {
  const t = useT();
  const { closePrompt, google, login, register, startGuest } = useAuthStore();
  const tabs: Tab[] = needsAccount ? ['login', 'register'] : ['login', 'register', 'guest'];
  const [tab, setTab] = useState<Tab>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // Runs after the dialog has opened and focused its close button.
  useEffect(() => form.current?.querySelector('input')?.focus(), []);
  const choose = (next: Tab) => { setTab(next); setError(null); };
  const keys = useRovingKeys(tabs, tab, choose);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    const password = String(data.get('password') ?? '');
    setBusy(true);
    setError(null);
    try {
      if (tab === 'login') await login(value('email'), password);
      else if (tab === 'guest') await startGuest(value('displayName'));
      else await register({ email: value('email'), displayName: value('displayName'), password });
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SteamModal title={t(needsAccount ? 'auth.rankedTitle' : 'auth.title')} onClose={closePrompt} surface="iron" width="27rem" testId="auth-modal">
      <div role="tablist" aria-label={t('auth.title')} className="segmented mb-5" {...keys}>
        {tabs.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`auth-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="auth-panel"
            tabIndex={tab === id ? 0 : -1}
            data-testid={`auth-tab-${id}`}
            onClick={() => choose(id)}
          >
            {t(`auth.${id}`)}
          </button>
        ))}
      </div>
      <form key={tab} ref={form} id="auth-panel" role="tabpanel" aria-labelledby={`auth-tab-${tab}`} className="space-y-3" onSubmit={(e) => void submit(e)}>
        {tab !== 'guest' && <Field name="email" label="auth.email" type="email" autoComplete="email" />}
        {tab !== 'login' && <Field name="displayName" label="auth.displayName" maxLength={40} autoComplete="nickname" />}
        {tab === 'login' && <Field name="password" label="auth.password" type="password" autoComplete="current-password" />}
        {tab === 'register' && (
          <Field name="password" label="auth.password" type="password" minLength={8} maxLength={200} autoComplete="new-password" />
        )}
        {error && <p role="alert" className="form-error" data-testid="auth-error">{error}</p>}
        <button type="submit" className="steam-pill form-submit" disabled={busy} data-testid="auth-submit">
          {t(SUBMIT[tab])}
        </button>
      </form>
      {google && (
        <>
          <div className="form-or"><span>{t('auth.or')}</span></div>
          <button type="button" className="google-button" data-testid="btn-google" onClick={() => window.location.assign(GOOGLE_LOGIN_URL)}>
            <GoogleMark />
            <span>{t('auth.google')}</span>
          </button>
        </>
      )}
    </SteamModal>
  );
}

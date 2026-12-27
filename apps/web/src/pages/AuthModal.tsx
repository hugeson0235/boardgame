import { useState, type FormEvent } from 'react';
import { GOOGLE_LOGIN_URL } from '../api/client';
import { Modal } from '../components/ui/Modal';
import { useT, type StringKey } from '../i18n';
import { describeError, useAuthStore } from '../store/authStore';

type Tab = 'login' | 'register' | 'guest';

interface FieldProps {
  name: string;
  label: StringKey;
  hint?: StringKey;
  type?: string;
  autoComplete?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
}
function Field({ name, label, hint, type = 'text', ...rest }: FieldProps) {
  const t = useT();
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] text-muted">{t(label)}</span>
      <input className="field" name={name} type={type} required data-testid={`auth-${name}`} {...rest} />
      {hint && <span className="mt-1 block text-[13px] text-muted">{t(hint)}</span>}
    </label>
  );
}

export function AuthModal() {
  const prompt = useAuthStore((s) => s.prompt);
  return prompt && <AuthForm needsAccount={prompt.needsAccount} />;
}

function AuthForm({ needsAccount }: { needsAccount: boolean }) {
  const t = useT();
  const { closePrompt, google, login, register, startGuest } = useAuthStore();
  const tabs: Tab[] = needsAccount ? ['login', 'register'] : ['login', 'register', 'guest'];
  const [tab, setTab] = useState<Tab>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '').trim();
    const password = String(data.get('password') ?? '');
    setBusy(true);
    setError(null);
    try {
      if (tab === 'login') await login(value('identifier'), password);
      else if (tab === 'guest') await startGuest(value('displayName'));
      else {
        await register({
          email: value('email'), username: value('username'), displayName: value('displayName'), password,
        });
      }
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  const submitLabel: Record<Tab, StringKey> = { login: 'auth.login', register: 'auth.register', guest: 'auth.guestStart' };
  return (
    <Modal title={t('auth.title')} onClose={closePrompt} width="26rem" testId="auth-modal">
      {needsAccount && <p className="mb-2 text-muted">{t('auth.rankedNeedsAccount')}</p>}
      <div role="tablist" className="mb-4 flex border-b border-line">
        {tabs.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-testid={`auth-tab-${id}`}
            className="flex-1 border-b-2 border-transparent py-2 text-sm text-muted aria-selected:border-accent aria-selected:text-ink"
            onClick={() => { setTab(id); setError(null); }}
          >
            {t(`auth.${id}`)}
          </button>
        ))}
      </div>
      <form key={tab} className="space-y-3" onSubmit={(e) => void submit(e)}>
        {tab === 'login' && <Field name="identifier" label="auth.identifier" autoComplete="username" />}
        {tab === 'register' && (
          <>
            <Field name="email" label="auth.email" type="email" autoComplete="email" />
            <Field name="username" label="auth.username" hint="auth.usernameHint" pattern="[A-Za-z0-9_\-]{3,32}" autoComplete="username" />
          </>
        )}
        {tab !== 'login' && <Field name="displayName" label="auth.displayName" maxLength={40} autoComplete="nickname" />}
        {tab === 'login' && <Field name="password" label="auth.password" type="password" autoComplete="current-password" />}
        {tab === 'register' && (
          <Field name="password" label="auth.password" hint="auth.passwordHint" type="password" minLength={8} autoComplete="new-password" />
        )}
        {tab === 'guest' && <p className="text-[13px] text-muted">{t('auth.guestHint')}</p>}
        {error && <p role="alert" className="text-sm text-danger-text" data-testid="auth-error">{error}</p>}
        <button type="submit" className="btn btn-primary w-full" disabled={busy} data-testid="auth-submit">
          {t(submitLabel[tab])}
        </button>
      </form>
      <div className="my-4 flex items-center gap-3 text-[13px] text-muted">
        <span className="h-px flex-1 bg-line" />{t('auth.or')}<span className="h-px flex-1 bg-line" />
      </div>
      <button
        type="button"
        className="btn w-full"
        disabled={!google}
        title={google ? undefined : t('auth.googleOff')}
        data-testid="btn-google"
        onClick={() => window.location.assign(GOOGLE_LOGIN_URL)}
      >
        {t('auth.google')}
      </button>
      {!google && <p className="mt-2 text-[13px] text-muted" data-testid="google-note">{t('auth.googleOff')}</p>}
    </Modal>
  );
}

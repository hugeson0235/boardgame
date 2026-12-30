import { create } from 'zustand';
import { api, ApiError } from '../api/client';
import type { Guest, Locale, RoomMode, User } from '../api/types';
import { errorText } from '../i18n/errors';
import { translate } from '../i18n';
import { useUiStore } from './uiStore';

const GUEST_TOKEN_KEY = 'boardgame-guest-token';

interface Prompt {
  needsAccount: boolean;
  resolve(signedIn: boolean): void;
}
interface AuthState {
  user: User | null;
  guest: Guest | null;
  /** Fallback for browsers that block the guest cookie on the WebSocket handshake. */
  guestToken: string | null;
  google: boolean;
  loaded: boolean;
  prompt: Prompt | null;
  init(): Promise<void>;
  login(identifier: string, password: string): Promise<void>;
  register(input: { email: string; username?: string; displayName: string; password: string }): Promise<void>;
  startGuest(displayName: string): Promise<void>;
  logout(): Promise<void>;
  changeLocale(locale: Locale): void;
  /** The nav can reopen sign-in for a guest. Only ranked seats require an account. */
  requireIdentity(reason?: RoomMode | 'sign-in'): Promise<boolean>;
  closePrompt(): void;
}

export const useAuthStore = create<AuthState>()((set, get) => {
  function signedIn(user: User): void {
    sessionStorage.removeItem(GUEST_TOKEN_KEY);
    set({ user, guest: null, guestToken: null });
    settle(true);
  }
  function settle(ok: boolean): void {
    const { prompt } = get();
    set({ prompt: null });
    prompt?.resolve(ok);
  }
  return {
    user: null,
    guest: null,
    guestToken: sessionStorage.getItem(GUEST_TOKEN_KEY),
    google: false,
    loaded: false,
    prompt: null,

    async init() {
      const params = new URLSearchParams(window.location.search);
      const outcome = params.get('auth');
      if (outcome) {
        const denied = params.get('reason') === 'access_denied';
        const key = outcome === 'google_success' ? 'auth.googleOk' : denied ? 'auth.googleDenied' : 'auth.googleFailed';
        const { locale, toast } = useUiStore.getState();
        toast(translate(locale, key), outcome === 'google_success' ? 'info' : 'error');
        window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      }
      const [me, providers] = await Promise.allSettled([api.me(), api.providers()]);
      // Signing in can overtake this check. Its answer is then out of date and must not undo that.
      if (me.status === 'fulfilled' && !get().user && !get().guest) {
        set({ user: me.value.user, guest: me.value.user ? null : me.value.guest });
        if (me.value.user) useUiStore.getState().setLocale(me.value.user.preferredLocale);
      }
      set({ google: providers.status === 'fulfilled' && providers.value.google, loaded: true });
    },
    async login(identifier, password) {
      const { user } = await api.login({ identifier, password });
      useUiStore.getState().setLocale(user.preferredLocale);
      signedIn(user);
    },
    async register(input) {
      const { user } = await api.register(input);
      signedIn(user);
      // The account starts with the server's default language; keep the one being used.
      get().changeLocale(useUiStore.getState().locale);
    },
    async startGuest(displayName) {
      const { guest, guestToken } = await api.guest(displayName);
      sessionStorage.setItem(GUEST_TOKEN_KEY, guestToken);
      set({ guest, guestToken });
      settle(!get().prompt?.needsAccount);
    },
    async logout() {
      await api.logout();
      sessionStorage.removeItem(GUEST_TOKEN_KEY);
      set({ user: null, guest: null, guestToken: null });
    },
    changeLocale(locale) {
      useUiStore.getState().setLocale(locale);
      const { user } = get();
      if (!user || user.preferredLocale === locale) return;
      set({ user: { ...user, preferredLocale: locale } });
      // Only a convenience for other devices: the choice is already saved on this one.
      api.updateMe({ preferredLocale: locale }).catch(() => undefined);
    },
    requireIdentity(reason) {
      const { user, guest, prompt } = get();
      const needsAccount = reason === 'ranked';
      if (user || (guest && !needsAccount && reason !== 'sign-in')) return Promise.resolve(true);
      prompt?.resolve(false);
      return new Promise((resolve) => set({ prompt: { needsAccount, resolve } }));
    },
    closePrompt: () => settle(false),
  };
});

export function describeError(err: unknown): string {
  const { locale } = useUiStore.getState();
  if (err instanceof ApiError) return errorText(locale, err.code, err.message);
  return err instanceof Error ? err.message : String(err);
}
export const toastError = (err: unknown) => useUiStore.getState().toast(describeError(err), 'error');

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Theme = 'night' | 'day';
export type MatView = 'physical' | 'table';
export type Route =
  | { view: 'hub' | 'history' | 'leaderboard' | 'play' }
  | { view: 'room-lobby'; roomId: string; spectate: boolean }
  | { view: 'replay'; matchId?: string };

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'error';
}

function toHash(route: Route): string {
  switch (route.view) {
    case 'hub': return '#/';
    case 'room-lobby': return `#/${route.spectate ? 'watch' : 'room'}/${encodeURIComponent(route.roomId)}`;
    case 'replay': return route.matchId ? `#/replay/${encodeURIComponent(route.matchId)}` : '#/replay';
    default: return `#/${route.view}`;
  }
}
export function parseHash(hash: string): Route {
  const [view, param] = hash.replace(/^#\/?/, '').split('/');
  const id = param ? decodeURIComponent(param) : undefined;
  if ((view === 'room' || view === 'watch') && id) return { view: 'room-lobby', roomId: id, spectate: view === 'watch' };
  if (view === 'replay') return id ? { view, matchId: id } : { view };
  if (view === 'history' || view === 'leaderboard' || view === 'play') return { view };
  return { view: 'hub' };
}

interface UiState {
  locale: 'ko' | 'en';
  theme: Theme;
  soundEnabled: boolean;
  hintsEnabled: boolean;
  hotseatCurtainEnabled: boolean;
  matView: MatView;
  /** The full-size player mat laid over the table. Never saved. */
  matModalOpen: boolean;
  route: Route;
  toasts: Toast[];
  setLocale(locale: 'ko' | 'en'): void;
  toggleTheme(): void;
  toggleSound(): void;
  toggleHints(): void;
  setCurtain(enabled: boolean): void;
  setMatView(view: MatView): void;
  setMatModalOpen(open: boolean): void;
  toggleMatModal(): void;
  navigate(route: Route): void;
  toast(text: string, tone?: Toast['tone']): void;
  dismissToast(id: number): void;
}

type PersistedUiState = Pick<
  UiState,
  'locale' | 'theme' | 'soundEnabled' | 'hintsEnabled' | 'hotseatCurtainEnabled' | 'matView'
>;

const DEFAULT_PERSISTED_UI: PersistedUiState = {
  locale: 'ko',
  theme: 'night',
  soundEnabled: false,
  hintsEnabled: true,
  hotseatCurtainEnabled: true,
  matView: 'table',
};

let nextToast = 1;

export const useUiStore = create<UiState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_PERSISTED_UI,
      matModalOpen: false,
      route: parseHash(window.location.hash),
      toasts: [],
      setLocale: (locale) => set({ locale }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'night' ? 'day' : 'night' })),
      toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),
      toggleHints: () => set((s) => ({ hintsEnabled: !s.hintsEnabled })),
      setCurtain: (hotseatCurtainEnabled) => set({ hotseatCurtainEnabled }),
      setMatView: (matView) => set({ matView }),
      setMatModalOpen: (matModalOpen) => set({ matModalOpen }),
      toggleMatModal: () => set((s) => ({ matModalOpen: !s.matModalOpen })),
      navigate: (route) => {
        set({ route });
        const hash = toHash(route);
        if (window.location.hash !== hash) window.history.pushState(null, '', hash);
      },
      toast: (text, tone = 'info') => {
        const id = nextToast++;
        set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
        window.setTimeout(() => get().dismissToast(id), tone === 'error' ? 6000 : 3500);
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: 'boardgame-ui',
      version: 1,
      migrate: (persisted, version): PersistedUiState => {
        const prev = persisted && typeof persisted === 'object' ? (persisted as Partial<PersistedUiState>) : {};
        return {
          ...DEFAULT_PERSISTED_UI,
          ...prev,
          matView: version < 1 ? 'table' : (prev.matView ?? 'table'),
        };
      },
      partialize: ({ locale, theme, soundEnabled, hintsEnabled, hotseatCurtainEnabled, matView }) =>
        ({ locale, theme, soundEnabled, hintsEnabled, hotseatCurtainEnabled, matView }),
    },
  ),
);

const syncRoute = () => useUiStore.setState({ route: parseHash(window.location.hash) });
window.addEventListener('popstate', syncRoute);
window.addEventListener('hashchange', syncRoute);

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type Theme = 'night' | 'day';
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
  hotseatCurtainEnabled: boolean;
  /** The procedural Victorian soundscape, separate from the move cues. */
  ambientEnabled: boolean;
  /** The synthesised chamber music, separate from the soundscape. */
  musicEnabled: boolean;
  /** Lets the camera follow an opponent's turn across the map. */
  autoCameraEnabled: boolean;
  /** 0..1, applied to the cues, the soundscape and the music alike. */
  masterVolume: number;
  /** The full-size player mat laid over the table. Never saved. */
  matModalOpen: boolean;
  route: Route;
  toasts: Toast[];
  setLocale(locale: 'ko' | 'en'): void;
  toggleTheme(): void;
  toggleSound(): void;
  setCurtain(enabled: boolean): void;
  setMatModalOpen(open: boolean): void;
  toggleMatModal(): void;
  toggleAmbient(): void;
  toggleMusic(): void;
  toggleAutoCamera(): void;
  setMasterVolume(volume: number): void;
  navigate(route: Route): void;
  toast(text: string, tone?: Toast['tone']): void;
  dismissToast(id: number): void;
}

type PersistedUiState = Pick<
  UiState,
  | 'locale' | 'theme' | 'soundEnabled' | 'hotseatCurtainEnabled'
  | 'ambientEnabled' | 'masterVolume' | 'musicEnabled' | 'autoCameraEnabled'
>;

const DEFAULT_PERSISTED_UI: PersistedUiState = {
  locale: 'ko',
  theme: 'night',
  soundEnabled: false,
  hotseatCurtainEnabled: true,
  ambientEnabled: false,
  masterVolume: 0.75,
  musicEnabled: false,
  autoCameraEnabled: true,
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
      setCurtain: (hotseatCurtainEnabled) => set({ hotseatCurtainEnabled }),
      setMatModalOpen: (matModalOpen) => set({ matModalOpen }),
      toggleMatModal: () => set((s) => ({ matModalOpen: !s.matModalOpen })),
      toggleAmbient: () => set((s) => ({ ambientEnabled: !s.ambientEnabled })),
      toggleMusic: () => set((s) => ({ musicEnabled: !s.musicEnabled })),
      toggleAutoCamera: () => set((s) => ({ autoCameraEnabled: !s.autoCameraEnabled })),
      setMasterVolume: (volume) => set({ masterVolume: Math.min(1, Math.max(0, volume)) }),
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
      version: 5,
      migrate: (persisted): PersistedUiState => {
        // Version 2 added the ambience and volume settings, version 3 the music and the automatic
        // camera, and version 4 dropped the drawer's mat. Version 5 dropped the idle legal-move hints, so the
        // board is silent for everyone, and the smoke switch. The defaults fill in what an older save lacks.
        const { matView: _mat, hintsEnabled: _hints, ambientFxEnabled: _fx, ...prev } = (persisted && typeof persisted === 'object' ? persisted : {}) as
          Partial<PersistedUiState> & { matView?: unknown; hintsEnabled?: unknown; ambientFxEnabled?: unknown };
        return { ...DEFAULT_PERSISTED_UI, ...prev };
      },
      partialize: ({
        locale, theme, soundEnabled, hotseatCurtainEnabled,
        ambientEnabled, masterVolume, musicEnabled, autoCameraEnabled,
      }): PersistedUiState => ({
        locale, theme, soundEnabled, hotseatCurtainEnabled,
        ambientEnabled, masterVolume, musicEnabled, autoCameraEnabled,
      }),
    },
  ),
);

const syncRoute = () => useUiStore.setState({ route: parseHash(window.location.hash) });
window.addEventListener('popstate', syncRoute);
window.addEventListener('hashchange', syncRoute);

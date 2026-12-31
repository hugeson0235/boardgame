const BASE = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`;

/** Prefix a static file in `public/` with Vite's configured base path so subpath deploys find it. */
export const assetUrl = (path: string) => `${BASE}${path.replace(/^\/+/, '')}`;

/** Publish subpath-safe CSS background URLs for stylesheets referencing `public/assets/`. */
export function applyCssAssetVars(): void {
  const root = document.documentElement.style;
  root.setProperty('--asset-card-back', `url("${assetUrl('assets/card-back.webp')}")`);
  root.setProperty('--asset-board-night', `url("${assetUrl('assets/board-night.webp')}")`);
  root.setProperty('--asset-board-day', `url("${assetUrl('assets/board-day.webp')}")`);
}

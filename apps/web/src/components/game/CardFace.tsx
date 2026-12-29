import { memo, type ReactNode } from 'react';
import { CITIES, cardName, type Card, type Region } from '@boardgame/game-brass-birmingham';
import { bilingual, useLocale, useT, type StringKey } from '../../i18n';
import { bakeArt, useBakedArt } from '../../lib/bakedArt';
import { REGION_COLORS } from '../board/BoardSvg';
import { IndustryThumb } from '../board/IndustryArt';

/*
 * Card paintings. Their clouds, glows and canvas grain come from SVG filters, which are far too slow to
 * run on the page. They run once, while the scene is baked into a bitmap; until that is ready a card
 * shows the same scene without them.
 */
const seeded = (n: number) => {
  const x = Math.sin(n * 91.7 + 3.3) * 43758.5453;
  return x - Math.floor(x);
};
interface Sky {
  /** Top, middle and horizon. */
  colors: [string, string, string];
  cloud: string;
  /** The light source: a moon, a sunset or a furnace. */
  light: { x: number; y: number; r: number; color: string };
}

const dataUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
function paint({ colors, cloud, light }: Sky, body: string, defs = '') {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 200 200"><defs>
<linearGradient id="sky" x2="0" y2="1"><stop offset="0" stop-color="${colors[0]}"/><stop offset=".45" stop-color="${colors[1]}"/><stop offset=".76" stop-color="${colors[2]}"/></linearGradient>
<radialGradient id="light"><stop offset="0" stop-color="${light.color}" stop-opacity=".95"/><stop offset=".3" stop-color="${light.color}" stop-opacity=".42"/><stop offset="1" stop-color="${light.color}" stop-opacity="0"/></radialGradient>
<radialGradient id="lamp"><stop offset="0" stop-color="#fff3c0"/><stop offset=".18" stop-color="#ffc759" stop-opacity=".85"/><stop offset="1" stop-color="#ff9a2e" stop-opacity="0"/></radialGradient>
<linearGradient id="round"><stop offset="0" stop-color="#000" stop-opacity=".62"/><stop offset=".45" stop-color="#000" stop-opacity=".12"/><stop offset=".78" stop-color="#ffd9a0" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
<linearGradient id="fall" x2="0" y2="1"><stop offset="0" stop-color="#ffe3b0" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>
<radialGradient id="edge" cy=".46" r=".74"><stop offset=".55" stop-opacity="0"/><stop offset="1" stop-opacity=".68"/></radialGradient>
<filter id="b2" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2"/></filter>
<filter id="b5" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5"/></filter>
<filter id="ripple" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".02 .16" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter>
<filter id="clouds" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".011 .034" numOctaves="4" seed="8"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 2.6 0 0 0 -1.05" result="a"/><feFlood flood-color="${cloud}"/><feComposite in2="a" operator="in"/></filter>
<filter id="canvas" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".09 .3" numOctaves="3" seed="2"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 .9 0 0 0 0 .7 0 0 0 1.5 -.68"/></filter>${defs}</defs>
<rect width="200" height="200" fill="url(#sky)"/><rect width="200" height="150" filter="url(#clouds)" opacity=".7"/>
<circle cx="${light.x}" cy="${light.y}" r="${light.r * 3.6}" fill="url(#light)"/>${body}
<rect width="200" height="200" filter="url(#canvas)" opacity=".16"/><rect width="200" height="200" fill="url(#edge)"/></svg>`;
  const plain = svg.replace(/<filter .*?<\/filter>/gs, '').replace(/<rect [^>]*filter="[^>]*\/>/g, '').replace(/ filter="[^"]*"/g, '');
  return bakeArt(dataUrl(plain), 400, dataUrl(svg));
}

/** Rows of panes, most of them lit. */
function panes(x: number, y: number, columns: number, rows: number, dx: number, dy: number, w: number, h: number, seed: number) {
  let lit = '';
  let dark = '';
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const pane = `M${x + c * dx} ${y + r * dy}v${-h * 0.75}q${w / 2} ${-h * 0.5} ${w} 0v${h * 0.75}z`;
      if (seeded(seed + r * 17 + c) > 0.24) lit += pane;
      else dark += pane;
    }
  }
  return `<path d="${dark}" fill="#0c0f14"/><path d="${lit}" fill="#ff9d2e" filter="url(#b2)" opacity=".8"/><path d="${lit}" fill="#ffd37a"/>`;
}
const smoke = (x: number, y: number, tint: string, sway = 30) =>
  `<path d="M${x - 3} ${y}q-7-15 6-24t${sway * 0.4}-24q10-9 ${sway * 0.7}-8-14 10-11 22t-12 20q-13 5-9 14z" fill="${tint}" opacity=".5" filter="url(#b2)"/>`;
const stack = (x: number, y: number, w: number, h: number, color: string) =>
  `<path d="M${x} ${y}l1.500-${h}h${w - 3}l1.500 ${h}zM${x - 0.6} ${y - h + 4}v-4h${w + 1.2}v4z" fill="${color}"/><path d="M${x} ${y}l1.500-${h}h${w - 3}l1.500 ${h}z" fill="url(#round)"/>`;
const lamp = (x: number, y: number, h: number) =>
  `<circle cx="${x}" cy="${y - h}" r="26" fill="url(#lamp)" opacity=".9"/><path d="M${x - 1.2} ${y}v-${h - 6}h2.400v${h - 6}zM${x - 4} ${y - h - 5}h8l-1.6 11h-4.8zM${x - 5} ${y - h - 5}l5-4 5 4z" fill="#0b0c0e"/><path d="M${x - 2.4} ${y - h - 3.6}h4.800l-1 8h-2.8z" fill="#fff0b4"/>`;
/** Still water from `y` down, streaked with whatever burns above it. */
const water = (y: number, color: string, streaks: [number, string][]) =>
  `<rect y="${y}" width="200" height="${200 - y}" fill="${color}"/><g filter="url(#ripple)">${streaks.map(([x, c], i) => `<path d="M${x} ${y}h${5 + (i % 3) * 3}l2 ${(200 - y) * 0.86}h-${9 + (i % 3) * 3}z" fill="${c}" opacity=".55"/>`).join('')}</g><path d="M0 ${y}h200" stroke="#fff" stroke-opacity=".22"/><path d="M12 ${y + 13}h44M90 ${y + 9}h60M36 ${y + 24}h70M124 ${y + 27}h52" stroke="#fff" stroke-opacity=".14" stroke-width="1.2"/>`;
const boat = (x: number, y: number, color: string) =>
  `<g transform="translate(${x} ${y})"><path d="M-2 0h62q-3 9-10 10H6Q0 9-2 0z" fill="#14100e"/><path d="M-1 1h60" stroke="#d8a34e" stroke-width="1.3"/><path d="M10-9h30v9H10z" fill="${color}"/><path d="M8-10.5h34v2.500H8z" fill="#1c1512"/><path d="M14-6h5v4h-5zM23-6h5v4h-5zM32-6h5v4h-5z" fill="#ffd37a"/><path d="M42 0q8-7 16 0z" fill="#23272b"/></g>`;
const barrels = (x: number, y: number) =>
  [[0, 0], [15, 0], [30, 0], [7.5, -13], [22.5, -13]].map(([dx, dy]) =>
    `<g transform="translate(${x + dx!} ${y + dy!})"><circle r="7.6" fill="#2b1508"/><circle r="6.4" fill="#a8682f"/><path d="M-6 0H6M-5-3.4H5M-5 3.4H5" stroke="#5a2f12" stroke-width=".9"/><path d="M-4.6-4.6A6.500 6.5 0 0 1 4-5" fill="none" stroke="#ffc981" stroke-width="1.3"/></g>`).join('');

/** Derbyshire: a stone mill beside its canal, by moonlight. */
const teal = () => paint({ colors: ['#071b22', '#12444a', '#5f9a8c'], cloud: '#a8cfc4', light: { x: 156, y: 46, r: 14, color: '#d9f5e4' } }, `
<circle cx="156" cy="46" r="13" fill="#f4fbe6"/><circle cx="152" cy="43" r="3" fill="#c8dcc8" opacity=".6"/><circle cx="160" cy="50" r="2" fill="#c8dcc8" opacity=".6"/>
<path d="M0 116q36-30 74-14t62-10 64 12v50H0z" fill="#2c6462"/><path d="M0 128q50-20 92-4t108-14v44H0z" fill="#17413f"/>
${smoke(41, 44, '#d5e6dc')}${stack(34, 146, 13, 102, '#4a5350')}
<path d="M54 146V76l20-15 42 0 20 15v70z" fill="#0d1a1b"/><path d="M56 146V78h62v68z" fill="#6f7f78"/><path d="M56 146V78h62v68z" fill="url(#fall)"/><path d="M118 146V78l34 7v61z" fill="#36463f"/>
<path d="M52 79l11-19h50l9 19z" fill="#223a40"/><path d="M122 79l-9-19 33 8 10 18z" fill="#13262b"/><path d="M63 60h50" stroke="#bfe0d6" stroke-width="1.4" opacity=".7"/>
<path d="M82 60V48h12v12zM80 48l8-8 8 8z" fill="#5d6d68"/><path d="M86 57v-5h4v5z" fill="#ffd37a"/>
${panes(61, 93, 6, 4, 9.4, 15, 5, 9, 3)}${panes(123, 98, 3, 4, 9.4, 14.5, 4.5, 8, 60)}
<circle cx="154" cy="142" r="17" fill="none" stroke="#120d09" stroke-width="5"/><circle cx="154" cy="142" r="17" fill="none" stroke="#7a5a35" stroke-width="2.2"/><path d="M137 142h34M154 125v34M142 130l24 24M166 130l-24 24" stroke="#5d4327" stroke-width="2.2"/>
<path d="M0 146h200v8H0z" fill="#29352f"/><path d="M0 147h200" stroke="#a6bfae" stroke-width="1" opacity=".5"/>
${water(154, '#0c2c33', [[150, '#e6fff0'], [158, '#e6fff0'], [62, '#ffb84a'], [80, '#ffb84a'], [98, '#ffb84a'], [40, '#6fa59b']])}${boat(20, 172, '#1f6a60')}`);

/** Staffordshire: bottle kilns firing at twilight. */
const blue = () => {
  const kiln = (x: number, y: number, s: number, color: string) => `<g transform="translate(${x} ${y}) scale(${s})">
<ellipse cx="0" cy="-104" rx="22" ry="16" fill="url(#lamp)" opacity=".8"/><path d="M-32 0q-5-40 15-62 7-9 7-34h20q0 25 7 34 20 22 15 62z" fill="${color}"/>
<path d="M-32-12q32 9 64 0M-31-30q31 9 62 0M-26-46q26 8 52 0M-17-62q17 6 34 0M-11-78q11 4 22 0" fill="none" stroke="#1c0f0d" stroke-width="2.2" opacity=".6"/>
<path d="M-32 0q-5-40 15-62 7-9 7-34h20q0 25 7 34 20 22 15 62z" fill="url(#round)"/><path d="M-12-99h24v6h-24z" fill="#2a1713"/>
<path d="M-9 0v-13q9-13 18 0V0z" fill="#ff8a22"/><path d="M-6 0v-11q6-9 12 0V0z" fill="#ffe49a"/><ellipse cy="3" rx="26" ry="9" fill="url(#lamp)" opacity=".75"/></g>`;
  return paint({ colors: ['#0f1c40', '#3d5790', '#f0a878'], cloud: '#e9b6a8', light: { x: 34, y: 124, r: 26, color: '#ffc27a' } }, `
<path d="M0 132q40-14 84-6t116-8v40H0z" fill="#3a466e"/><path d="M0 146v-14l12-8 14 8v-10l14-9 16 10v23zM150 146v-22l16-10 14 9v-8l20-9v40z" fill="#1c2546"/>${panes(160, 136, 4, 1, 9, 9, 4, 7, 9)}
${smoke(58, 52, '#d9c6cf', 40)}${smoke(150, 66, '#c9b9cc', 34)}${smoke(103, 24, '#e6cfc9', 46)}
${kiln(52, 160, 0.9, '#7d4637')}${kiln(152, 160, 0.8, '#6b3c38')}
<path d="M0 158h200v42H0z" fill="#22243a"/>${kiln(103, 172, 1.16, '#a15a3e')}
<path d="M0 178q100-12 200 0v22H0z" fill="#191a2b"/><path d="M8 184h22M44 190h30M88 184h28M128 191h26M160 184h28" stroke="#6d6f94" stroke-width="1.6" opacity=".5"/>
<ellipse cx="103" cy="182" rx="54" ry="14" fill="url(#lamp)" opacity=".65"/>
<g fill="#c9804e" stroke="#2a120b"><path d="M18 186q-6-8 1-15h9q7 7 1 15zM36 188q-5-6 0-12h8q5 6 0 12z"/><path d="M168 187q-6-9 1-16h9q7 7 1 16z"/></g>`);
};

/** The Midlands: a brewery wharf under its gas lamps. */
const red = () => paint({ colors: ['#1f0b16', '#6b1f26', '#e88a4a'], cloud: '#e08a62', light: { x: 170, y: 112, r: 24, color: '#ffb060' } }, `
<path d="M0 134l22-12 24 8 30-16 40 14 34-10 50 12v30H0z" fill="#4a1a22"/>
${smoke(126, 36, '#dba892', 44)}${stack(119, 148, 14, 114, '#7c3526')}
<path d="M22 148V62h34v86z" fill="#8e3b28"/><path d="M22 148V62h34v86z" fill="url(#fall)"/><path d="M18 63 39 30l21 33z" fill="#2c2229"/><path d="M39 30l21 33H39z" fill="#463440"/><path d="M34 32h10v-7H34z" fill="#c9b18c"/>
<path d="M56 148V88h62v60z" fill="#a4482e"/><path d="M56 148V88h62v60z" fill="url(#fall)"/><path d="M52 89l10-17h52l9 17z" fill="#33262c"/><path d="M62 72h52" stroke="#f3b37c" stroke-width="1.3" opacity=".7"/>
<path d="M134 148v-44h54v44z" fill="#7d3525"/><path d="M134 148v-44h54v44z" fill="url(#fall)"/><path d="M130 105l31-19 31 19z" fill="#2c2026"/>
${panes(27, 80, 3, 4, 9.5, 17, 5, 10, 14)}${panes(61, 104, 6, 2, 9.3, 17, 5, 10, 30)}${panes(140, 120, 5, 1, 9.6, 12, 5, 9, 44)}
<path d="M66 148v-15q9-9 18 0v15zM146 148v-17q14-12 28 0v17z" fill="#1c0d0b"/><path d="M69 148v-13q6-6 12 0v13z" fill="#ffb648"/>
<path d="M0 148h200v12H0z" fill="#3b2a26"/><path d="M0 149h200" stroke="#d99a68" opacity=".6"/><path d="M16 160v18M70 160v14M128 160v16M184 160v18" stroke="#1b110f" stroke-width="4"/>
${water(160, '#2a1220', [[26, '#ffb84a'], [64, '#ffb84a'], [92, '#ff9c48'], [112, '#ffcf80'], [176, '#ff9048']])}
${lamp(112, 150, 40)}${lamp(12, 152, 46)}${barrels(142, 150)}${boat(56, 182, '#8d2b22')}`);

/** The Black Country: the iron bridge in front of a furnace in full blast. */
const brown = () => {
  const ribs = Array.from({ length: 13 }, (_, i) => {
    const x = 32 + i * 11.3;
    const arch = 156 - Math.sqrt(Math.max(0, 1 - ((x - 100) / 74) ** 2)) * 58;
    return `M${x.toFixed(1)} 90V${arch.toFixed(1)}`;
  }).join('');
  return paint({ colors: ['#170d0a', '#6b3115', '#ffa63f'], cloud: '#ffb066', light: { x: 58, y: 74, r: 32, color: '#ffb23e' } }, `
<path d="M50 78q-22-32 2-54 22-20 60-16-26 6-24 20t-14 50z" fill="#ffb14a" opacity=".55" filter="url(#b5)"/>${smoke(152, 40, '#c78e62', 40)}
<path d="M0 128l30-20 26 6 44-10 48 6 52-18v60H0z" fill="#4b2714"/>
<path d="M36 120l5-54h32l6 54z" fill="#5d3a28"/><path d="M36 120l5-54h32l6 54z" fill="url(#round)"/><path d="M37 68h40v-7H37z" fill="#20130d"/><ellipse cx="57" cy="60" rx="17" ry="7" fill="#fff0a8"/><ellipse cx="57" cy="54" rx="26" ry="20" fill="url(#lamp)"/>
<path d="M39 84h36M38 98h39" stroke="#1d110b" stroke-width="2.4"/>${stack(148, 110, 11, 72, '#54301f')}${stack(166, 108, 9, 52, '#46281a')}
<path d="M126 116v-24l14-9 14 9 14-9 14 9v24z" fill="#33190f"/>${panes(130, 110, 5, 1, 10, 9, 5, 10, 21)}
<path d="M0 104q18 2 28 14v44H0zM200 104q-18 2-28 14v44h28z" fill="#2c1a10"/><path d="M2 106q16 2 25 13M198 106q-16 2-25 13" fill="none" stroke="#e08a3e" stroke-width="1.5" opacity=".6"/>
${water(152, '#3a1b0c', [[44, '#ffcf6a'], [56, '#fff0a8'], [68, '#ffb23e'], [100, '#ff8c2e'], [136, '#ffb84a']])}
<g fill="none"><path d="M26 156a74 58 0 0 1 148 0M36 156a64 49 0 0 1 128 0M18 90h164" stroke="#0b0706" stroke-width="6"/><path d="${ribs}" stroke="#0b0706" stroke-width="3.4"/><path d="M26 156a74 58 0 0 1 148 0M36 156a64 49 0 0 1 128 0" stroke="#8a4d2a" stroke-width="2.4"/><path d="${ribs}" stroke="#6e3c22" stroke-width="1.3"/><path d="M14 88h172" stroke="#c2733a" stroke-width="2.6"/></g>
<path d="M14 88v-9M30 88v-9M46 88v-9M62 88v-9M78 88v-9M94 88v-9M110 88v-9M126 88v-9M142 88v-9M158 88v-9M174 88v-9M186 88v-9M12 79h176" stroke="#0b0706" stroke-width="1.8"/>
<path d="M92 86v-9l3-3 3 3v9zM88 87l2-7h3v7z" fill="#0b0706"/>`);
};

/** Birmingham: a railway viaduct above the lit canal basin. */
const purple = () => {
  const arches = [0, 1, 2, 3, 4].map((i) => `M${6 + i * 40} 146v-28q14-24 28 0v28z`).join('');
  return paint({ colors: ['#130f2c', '#4c3579', '#e58f9a'], cloud: '#c79bd0', light: { x: 118, y: 104, r: 26, color: '#ffc09a' } }, `
${smoke(30, 42, '#c9b0d6', 40)}${smoke(172, 34, '#c9b0d6', 24)}<path d="M0 104V72l12-8 14 8v-6l18-10 18 10v10h20V62l14-9 14 9v18h22V60l16-10 16 10v8l20-10 16 8v50H0z" fill="#33275c"/>${stack(24, 104, 11, 62, '#4a3560')}${stack(166, 104, 11, 70, '#4a3560')}
<path d="M90 54l7-26 7 26z" fill="#33275c"/>${panes(46, 84, 3, 2, 8, 12, 4, 7, 5)}${panes(136, 84, 4, 2, 8, 12, 4, 7, 15)}
<path d="M0 98h200v50H0z" fill="#8a4a3c"/><path d="M0 98h200v50H0z" fill="url(#fall)"/><path d="M0 106h200M0 114h200M0 124h200M0 134h200" stroke="#3c1c1f" stroke-width=".8" opacity=".6"/>
<path d="${arches}" fill="#ff9f42"/><path d="${arches}" fill="#1b1230" opacity=".55"/><path d="${arches}" fill="none" stroke="#d9a07a" stroke-width="2.4"/>
${[20, 60, 100, 140, 180].map((x) => `<circle cx="${x}" cy="134" r="17" fill="url(#lamp)" opacity=".85"/>`).join('')}
<path d="M0 95h200v5H0z" fill="#2a1a2b"/><path d="M0 95h200" stroke="#f0b49a" stroke-width="1.2"/>
<g transform="translate(52 95)"><path d="M46-22q-8-18 14-26 24-8 44-4-20 4-24 14t-22 18z" fill="#efd3dd" opacity=".6" filter="url(#b2)" transform="translate(-10 0)"/><path d="M0-4v-17h15v5h26v-10h7v10h6v12zM-26-4v-13h22v13zM-52-4v-13h22v13z" fill="#130c1c"/><path d="M3-17h8v6H3zM-22-14h5v5h-5zM-13-14h5v5h-5zM-48-14h5v5h-5zM-39-14h5v5h-5z" fill="#ffd37a"/><g fill="#130c1c" stroke="#a97b8d"><circle cx="7" cy="-3" r="4"/><circle cx="20" cy="-3" r="4"/><circle cx="33" cy="-3" r="4"/><circle cx="46" cy="-2" r="3"/></g></g>
<path d="M0 146h200v9H0z" fill="#35263a"/><path d="M0 147h200" stroke="#d3a3b4" opacity=".5"/>
${water(155, '#1e1738', [[16, '#ffb84a'], [56, '#ffb84a'], [96, '#ffcf80'], [136, '#ffb84a'], [176, '#ffb84a']])}${boat(16, 172, '#6b3f8f')}${boat(112, 184, '#9a4152')}${lamp(98, 156, 32)}`);
};

/** Wild location: the county map unrolled in a merchant's study. */
const study = () => paint({ colors: ['#1d120b', '#4a2c16', '#7a4a20'], cloud: '#a86a2e', light: { x: 160, y: 72, r: 30, color: '#ffce73' } }, `
<path d="M0 0h200v118H0z" fill="#2b190d" opacity=".55"/><path d="M58 8h64v82H58z" fill="#130b06"/><path d="M62 90V34q28-34 56 0v56z" fill="#1d3350"/><path d="M62 70q16-10 28-2t28-6v28H62z" fill="#0f1c2b"/><circle cx="104" cy="42" r="7" fill="#f6efcf"/><path d="M90 14v76M62 56h56" stroke="#3a2110" stroke-width="3"/>
<path d="M0 22h46v5H0zM0 58h46v5H0z" fill="#5b371a"/><path d="M3 22V4h7v18zM11 22V7h6v15zM18 22V3h8v19zM27 22V8h6v14zM4 58V36h8v22zM13 58V40h6v18zM20 58V34h9v24zM32 58l5-20 7 2-5 18z" fill="#7a2e20"/><path d="M11 22V7h6v15zM27 22V8h6v14zM13 58V40h6v18z" fill="#2f5b52"/><path d="M4 9h5M19 8h6M5 42h6M21 40h7" stroke="#e8bf6a" stroke-width="1.6"/>
<path d="M0 116h200v84H0z" fill="#4a2a14"/><path d="M0 116h200" stroke="#c98a45" stroke-width="2"/><path d="M0 132q100-6 200 4M0 176q90 8 200-4" stroke="#2a160a" stroke-width="1.6" opacity=".6" fill="none"/>
<path d="M14 174 40 122q60-9 124 2l22 50q-84 14-172 0z" fill="#1a0e06" opacity=".6" transform="translate(3 6)"/><path d="M14 174 40 122q60-9 124 2l22 50q-84 14-172 0z" fill="#ecd29a"/><path d="M14 174 40 122q60-9 124 2l22 50q-84 14-172 0z" fill="url(#light)" opacity=".4"/>
<g fill="none" stroke-linejoin="round"><path d="M46 128q50-7 112 2l18 40q-78 11-150 0z" stroke="#8a5a22" stroke-width="1.3"/><path d="M52 164q14-16 30-13t24-13 22 6 34-10" stroke="#3c7c96" stroke-width="3.4"/><path d="M58 138l28 8 30 20M86 146l40-12M116 166l34-14" stroke="#9a3a22" stroke-width="1.7" stroke-dasharray="4 2.5"/></g>
<g fill="#9a2d1c" stroke="#4e140b" stroke-width=".8"><circle cx="58" cy="138" r="3"/><circle cx="86" cy="146" r="3.6"/><circle cx="126" cy="134" r="3"/><circle cx="116" cy="166" r="3"/><circle cx="150" cy="152" r="3"/></g>
<g transform="translate(66 168) scale(1 .62)"><circle r="17" fill="#6b4517"/><circle r="15" fill="#e3b65a"/><circle r="11.5" fill="#fbf1d4"/><path d="M0-10 3 0 0 10-3 0z" fill="#8c2517"/><path d="M-10 0 0-3 10 0 0 3z" fill="#2c3b46"/></g>
<path d="M104 178l40-40 4 3-42 40z" fill="#d9a94e" stroke="#5a390f"/>
<ellipse cx="164" cy="124" rx="16" ry="5" fill="#a87832"/><path d="M158 122V84h12v38z" fill="#f4e4bd"/><path d="M158 122V84h12v38z" fill="url(#round)"/><path d="M164 84v-6" stroke="#2b1708" stroke-width="1.4"/><circle cx="164" cy="70" r="34" fill="url(#lamp)" opacity=".9"/><path d="M164 58q8 11 0 20-8-9 0-20z" fill="#fff6cf"/>
<g transform="translate(24 98)"><path d="M-12 22h24l-4-6h-16z" fill="#6b4517"/><path d="M0 16v-5" stroke="#c99b4a" stroke-width="3"/><circle cy="-7" r="19" fill="#2f6b74"/><path d="M-13-16q8-8 14-3t10 0q-2 10-11 9t-6 9-8-3 1-12zM4 4q6-5 10 0-4 7-9 6z" fill="#c9b26a"/><circle cy="-7" r="19" fill="url(#round)"/><path d="M-17-18A22 22 0 0 0 14 11" fill="none" stroke="#e3b65a" stroke-width="2"/></g>`);

/** Wild industry: an express crossing the great iron bridge at sunrise. */
const railway = () => {
  const truss = Array.from({ length: 9 }, (_, i) => `M${i * 25 - 6} 122l12.500 26 12.5-26`).join('');
  return paint({ colors: ['#21304a', '#b0683a', '#ffd070'], cloud: '#ffd9a0', light: { x: 44, y: 92, r: 30, color: '#ffe08a' } }, `
<circle cx="44" cy="94" r="14" fill="#fff3c4"/><path d="M0 124V104l14-7 16 7V92l18-9 16 9v32zM118 124V98l16-8 14 8v-8l20-9 18 9 14-6v40z" fill="#6b3f38"/>${stack(20, 118, 7, 46, '#5a3330')}${stack(140, 116, 8, 58, '#5a3330')}${stack(182, 118, 7, 44, '#5a3330')}${smoke(144, 58, '#ffdcae', 28)}
<path d="M0 158q50-12 100 0t100-4v46H0z" fill="#3a3a42"/>${water(164, '#4a3a3a', [[36, '#fff0b4'], [46, '#ffe08a'], [54, '#ffc45e'], [120, '#ff9f42'], [166, '#ffb84a']])}
<path d="M30 148h16l5 52H25zM144 148h16l5 52h-26z" fill="#5d4c44"/><path d="M30 148h16l5 52H25zM144 148h16l5 52h-26z" fill="url(#round)"/><path d="M29 160h18M28 172h20M27 184h22M143 160h18M142 172h20M141 184h22" stroke="#241a17" stroke-width="1.2"/>
<g fill="none"><path d="${truss}" stroke="#0e1013" stroke-width="5"/><path d="M-4 122h208M-4 148h208" stroke="#0e1013" stroke-width="7"/><path d="${truss}" stroke="#7b5a45" stroke-width="1.8"/><path d="M-4 120.5h208M-4 146.5h208" stroke="#d99a5a" stroke-width="1.8"/></g>
<path d="M138 74q-16-22 4-38-34-14-66 0T4 40q-6 22 26 24 14 16 44 8 30 12 64 2z" fill="#fff0d4" opacity=".8" filter="url(#b5)"/><path d="M137 72q-14-16-2-28-26-8-48 2-26-6-42 6 10 12 32 8 26 14 60 12z" fill="#fff9ea" opacity=".85" filter="url(#b2)"/>
<g stroke="#0a0b0d" stroke-width="1.6"><path d="M2 114V88h38v26z" fill="#6e2a1e"/><path d="M-2 88q23-9 46 0z" fill="#22262b"/><path d="M50 114V78h30v36z" fill="#1f4a3f"/><path d="M46 78q19-8 38 0z" fill="#22262b"/><path d="M80 112V88h70q7 0 7 12v12z" fill="#275a4c"/><path d="M130 88V70h11v18zM127 70h17v-5h-17z" fill="#22262b"/><path d="M98 88q0-11 7.5-11t7.500 11z" fill="#e0b04e"/><path d="M157 114l15 8h-26z" fill="#a03424"/></g>
<path d="M56 84h7v10h-7zM68 84h7v10h-7zM7 93h7v9H7zM19 93h7v9h-7zM30 93h6v9h-6z" fill="#ffd37a"/><path d="M82 92h72" stroke="#a9dcc4" stroke-width="2.4" opacity=".7"/><path d="M92 88v24M118 88v24M150 89v23" stroke="#e0b04e" stroke-width="1.8"/>
<g fill="#7a231a" stroke="#0a0b0d" stroke-width="2"><circle cx="70" cy="111" r="10"/><circle cx="95" cy="111" r="10"/><circle cx="120" cy="111" r="10"/><circle cx="144" cy="115" r="6"/><circle cx="12" cy="115" r="6"/><circle cx="31" cy="115" r="6"/></g><path d="M70 101v20M60 111h20M95 101v20M85 111h20M120 101v20M110 111h20" stroke="#e0b04e" stroke-width="1.2"/><path d="M68 113h54" stroke="#d8dcdf" stroke-width="3"/><circle cx="158" cy="98" r="15" fill="url(#lamp)"/>`);
};

const REGION_SCENES: Record<Region, string> = { teal: teal(), blue: blue(), red: red(), brown: brown(), purple: purple() };
const WILD_SCENES = { 'wild-location': study(), 'wild-industry': railway() };

function Scene({ src, flip = false }: { src: string; flip?: boolean }) {
  return <img src={useBakedArt(src)} alt="" draggable={false} className={`size-full object-cover ${flip ? '-scale-x-100' : ''}`} />;
}
/** The painting alone, also used on the piles of wild cards. */
export const WildScene = ({ type }: { type: keyof typeof WILD_SCENES }) => <Scene src={WILD_SCENES[type]} />;

function CardArt({ card }: { card: Card }): ReactNode {
  if (card.type === 'wild-location' || card.type === 'wild-industry') return <WildScene type={card.type} />;
  if (card.type === 'location') {
    // Neighboring towns share their region's view, half of them seen from the other bank.
    const index = CITIES.findIndex((c) => c.id === card.locationId);
    return <Scene src={REGION_SCENES[CITIES[index]!.region]} flip={index % 2 === 1} />;
  }
  if (card.industries.length === 1) return <IndustryThumb industry={card.industries[0]!} className="size-full !object-contain pt-[7px]" />;
  return (
    <span className="flex size-full items-end gap-[2px] bg-[#c59b52]">
      {card.industries.map((industry) => (
        <span key={industry} className="flex h-full min-w-0 flex-1 items-center justify-center overflow-hidden bg-[#2c3339] pt-2">
          <IndustryThumb industry={industry} className="w-[118%] max-w-none shrink-0 [mask-image:linear-gradient(transparent,#000_14%,#000_86%,transparent)]" />
        </span>
      ))}
    </span>
  );
}

const NAME_WIDTH = 66;
/** One line of the name. Long names shrink a little, then set narrower, like condensed type. */
function Line({ text, largest }: { text: string; largest: number }) {
  const ems = [...text].reduce((sum, c) => sum + (/[가-힣]/.test(c) ? 0.95 : /[\s/-]/.test(c) ? 0.35 : 0.57), 0);
  const fontSize = Math.max(11, Math.min(largest, NAME_WIDTH / ems));
  const squeeze = Math.min(1, NAME_WIDTH / (ems * fontSize));
  return (
    <span className="block whitespace-nowrap font-bold leading-[1.12]" style={{ fontSize, ...(squeeze < 1 ? { transform: `scaleX(${squeeze.toFixed(3)})` } : {}) }}>{text}</span>
  );
}

const CORNERS = ['left-[3px] top-[3px]', 'right-[3px] top-[3px]', 'left-[3px] bottom-[3px]', 'right-[3px] bottom-[3px]'];

/**
 * A printed card: wrought-iron frame, painting in an arched window, enamel crest and nameplate.
 * Memoized, because the hand and the dragged card render again on every pointer move.
 */
export const CardFace = memo(function CardFace({ card }: { card: Card }) {
  const t = useT();
  const locale = useLocale();
  const lines = bilingual(cardName(card), locale).primary.split(' / ');
  // One line of Hangul has the plate to itself. Two lines share it.
  const largest = locale === 'en' ? 13 : lines.length > 1 ? 12.5 : 15.5;
  const wild = card.type === 'wild-location' || card.type === 'wild-industry';
  const color = card.type === 'location' ? REGION_COLORS[CITIES.find((c) => c.id === card.locationId)!.region]
    : wild ? '#7d5715' : '#35424f';
  const kind: StringKey = card.type === 'location' ? 'hand.location' : card.type === 'industry' ? 'hand.industry' : 'hand.wild';
  return (
    <span className="card-frame relative flex h-full w-full flex-col p-[5px]" data-wild={wild || undefined}>
      <span className="card-arch relative mx-[2px] mt-[7px] block min-h-0 flex-1 p-[1.5px]">
        <span className="block size-full overflow-hidden bg-[#2c3339] [border-radius:inherit]"><CardArt card={card} /></span>
      </span>
      <span className="card-crest absolute left-1/2 top-[3px] z-[1] -translate-x-1/2 whitespace-nowrap px-2 text-[10.5px] font-bold leading-[15px] text-[#fdf6e2]" style={{ background: color }}>{t(kind)}</span>
      <span className="card-nameplate relative -mt-[5px] flex min-h-[33px] flex-col items-center justify-center overflow-hidden px-[3px] pb-px pt-[3px] text-center" style={{ borderTopColor: color }}>
        {lines.map((line) => <Line key={line} text={line} largest={largest} />)}
      </span>
      {CORNERS.map((at) => <span key={at} className={`absolute ${at} size-[4px] rounded-full bg-[#e3bd68] shadow-[0_0_0_1px_#3a270a]`} />)}
    </span>
  );
});

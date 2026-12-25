// The preview picture: a mountain road at dusk. Parts of it hide in shadow, so
// brightness, contrast and shadow boost have something real to reveal.
export const sceneArt = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a2747"/><stop offset=".48" stop-color="#5b5f8c"/><stop offset=".72" stop-color="#d98a76"/><stop offset=".86" stop-color="#f7c98b"/></linearGradient>
<linearGradient id="near" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2436"/><stop offset="1" stop-color="#0b0e16"/></linearGradient>
<radialGradient id="sun"><stop offset="0" stop-color="#fff3d2"/><stop offset=".25" stop-color="#ffd993" stop-opacity=".8"/><stop offset="1" stop-color="#ffb56b" stop-opacity="0"/></radialGradient>
<symbol id="scene" viewBox="0 0 800 300" preserveAspectRatio="xMidYMax slice">
<rect width="800" height="300" fill="url(#sky)"/>
<g fill="#fff"><circle cx="96" cy="38" r="1.300"/><circle cx="188" cy="72" r=".9"/><circle cx="262" cy="26" r="1.200"/><circle cx="391" cy="52" r=".8"/><circle cx="640" cy="34" r="1.300"/><circle cx="718" cy="80" r=".9"/><circle cx="545" cy="66" r=".8"/></g>
<circle cx="520" cy="196" r="120" fill="url(#sun)"/><circle cx="520" cy="196" r="17" fill="#fff6dd"/>
<path d="M0 206 78 150l54 40 76-74 92 82 64-38 70 46 88-60 84 52 66-46 128 60v98H0Z" fill="#6c5f84"/>
<path d="M0 232 104 184l92 42 108-58 96 58 104-22 96 26 108-46 92 40v76H0Z" fill="#3d4162"/>
<path d="M0 250c120-26 210-10 330 0s260-24 470-6v56H0Z" fill="url(#near)"/>
<path d="M150 300c70-22 190-24 270-34 60-8 66-16 34-20 70 2 92 14 40 28-50 12-120 14-150 26Z" fill="#2a2f42"/>
<path d="M196 298c80-20 170-20 240-32 44-8 50-14 22-19" fill="none" stroke="#ff3b3f" stroke-width="3" stroke-linecap="round"/>
<path d="M214 300c84-18 160-18 228-31 36-7 44-12 26-18" fill="none" stroke="#ff8a6b" stroke-width="1.200" stroke-linecap="round" opacity=".8"/>
<g fill="#0a0d15"><path d="m52 300 6-52-16 6 20-24-12 4 16-26-8 2 12-26 12 26-8-2 16 26-12-4 20 24-16-6 6 52Z"/><path d="m716 300 5-40-12 5 15-20-9 3 13-22-6 2 9-20 9 20-6-2 13 22-9-3 15 20-12-5 5 40Z"/></g>
</symbol>
<symbol id="shadow-detail" viewBox="0 0 800 300" preserveAspectRatio="xMidYMax slice"><g fill="#56648a"><path d="M606 282v-12l10-3 12-13h34l14 13 14 4v11Z"/><path d="m52 300 6-52-16 6 20-24-12 4 16-26-8 2 12-26 12 26-8-2 16 26-12-4 20 24-16-6 6 52Z" opacity=".55"/><path d="m116 300 2-26c-6-2-8-10-4-15 3-5 12-5 15 0 4 5 2 13-4 15l3 26Z"/></g><g fill="#0d111c"><circle cx="624" cy="283" r="6"/><circle cx="676" cy="283" r="6"/><path d="M622 266l9-9h12v9ZM647 257h13l8 9h-21Z"/></g></symbol>
</defs></svg>`;

const presets = { 4: 0.3, 5: 0, 6: -0.08, 7: -0.13, 8: -0.2 };
// Approximates the monitor's settings with CSS variables; a hint, not a measurement.
export function sceneStyle(read) {
  const part = (key, fallback) => {
    const c = read(key);
    return c && c.max ? c.value / c.max : fallback;
  };
  const warm =
    (presets[read("OP_14_SelectColorPreset")?.value] || 0) +
    (read("LowBlueMode")?.value ? 0.1 + part("LowBlueMode", 0) * 0.25 : 0);
  const gamma = (read("Gamma")?.value ?? 2) - 2;
  return [
    ["b", 0.42 + part("OP_10_Luminance", 0.6) * 0.95 - gamma * 0.04],
    ["c", 0.65 + part("OP_12_Contrast", 0.5) * 0.7 + gamma * 0.04],
    ["s", 0.55 + part("GameColor", 0.5) * 0.9],
    ["warm", Math.max(0, warm)],
    ["cool", Math.max(0, -warm)],
    ["shadow", part("ShadowControl", 0) * 0.95],
    ["hdr", read("windowsHDR")?.value ? 1 : 0],
  ]
    .map(([k, v]) => `--${k}:${v.toFixed(3)}`)
    .join(";");
}
export const picture = (style) =>
  `<div class="scene-picture" style="${style}"><svg class="scene-base"><use href="#scene"/></svg><svg class="scene-shadow"><use href="#shadow-detail"/></svg><i class="tint warm"></i><i class="tint cool"></i><i class="bloom"></i></div>`;

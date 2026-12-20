/**
 * Project Aanch — Dark & Light Kambal Pin Logo Kit (Figma Plugin)
 *
 * Uses node.rescale() so strokeWeight, cornerRadius, and dashPattern scale
 * proportionally across every size (16px favicon to 288px hero icon).
 */

const PALETTE = {
  pine: '#081d1b',
  deepPine: '#0f2d2a',
  cream: '#fff5dc',
  creamBorder: '#d8cdb0',
  parchment: '#f2e8cd',
  mint: '#86e4b5',
  emerald: '#126b54',
  crimson: '#ff5263',
  crimsonDeep: '#cf3348',
  crimsonLight: '#d72740',
  crimsonLightDeep: '#b51f37',
  mutedDark: '#a9c7bc',
  mutedLight: '#365c50',
  black: '#111111',
  white: '#ffffff',
};

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
  };
}

function solid(hex) {
  return [{ type: 'SOLID', color: hexToRgb(hex) }];
}

function kambalPinSvg({ mode = 'dark', small = false }) {
  const isLight = mode === 'light';
  const bg = isLight ? PALETTE.cream : PALETTE.pine;
  const pin = isLight ? PALETTE.pine : PALETTE.cream;
  const inner = bg;
  const house = isLight ? PALETTE.emerald : PALETTE.mint;
  const spark = isLight ? PALETTE.pine : PALETTE.cream;
  const beacon = isLight ? PALETTE.crimsonLight : PALETTE.crimson;
  const kBack = isLight ? PALETTE.crimsonLightDeep : PALETTE.crimsonDeep;
  const kFront = isLight ? PALETTE.crimsonLight : PALETTE.crimson;
  const bgRect = isLight
    ? `<rect x="${small ? 4 : 3}" y="${small ? 4 : 3}" width="${small ? 248 : 250}" height="${small ? 248 : 250}" rx="${small ? 62 : 56}" fill="${bg}" stroke="${PALETTE.creamBorder}" stroke-width="${small ? 8 : 6}"/>`
    : `<rect width="256" height="256" rx="${small ? 64 : 58}" fill="${bg}"/>`;

  if (small) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
      ${bgRect}
      <path fill="${pin}" d="M128 24c-43.08 0-78 34.92-78 78 0 49.4 57.6 91.4 72.4 101.4a9.8 9.8 0 0 0 11.2 0C148.4 193.4 206 151.4 206 102c0-43.08-34.92-78-78-78Z"/>
      <path fill="${inner}" d="M128 48c-29.82 0-54 24.18-54 54 0 33.4 35.6 63.4 49.1 72.8a8.6 8.6 0 0 0 9.8 0C146.4 165.4 182 135.4 182 102c0-29.82-24.18-54-54-54Z"/>
      <path fill="none" stroke="${house}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" d="M88 106l40-32 40 32"/>
      <path fill="none" stroke="${house}" stroke-width="17" stroke-linecap="round" d="M98 101v33M158 101v33"/>
      <circle cx="128" cy="122" r="14" fill="${beacon}"/>
      <path fill="${kBack}" d="M48 122c2 48 36 90 80 108 25-10 49-28 65-51-34 18-91 12-124-33-6-10-14-19-21-24Z"/>
      <path fill="${kFront}" d="M208 122c-2 48-36 90-80 108-27-12-52-30-68-54 35 19 95 14 126-30 7-9 15-19 22-24Z"/>
    </svg>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    ${bgRect}
    <path fill="${pin}" d="M128 26c-40.87 0-74 33.13-74 74 0 47.6 55.6 88.2 69.2 97.6a8.4 8.4 0 0 0 9.6 0C146.4 188.2 202 147.6 202 100c0-40.87-33.13-74-74-74Z"/>
    <path fill="${inner}" d="M128 48c-28.72 0-52 23.28-52 52 0 32.4 34.4 61.8 47.4 71a7.8 7.8 0 0 0 9.2 0C145.6 161.8 180 132.4 180 100c0-28.72-23.28-52-52-52Z"/>
    <path fill="none" stroke="${house}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" d="M88 106l40-32 40 32"/>
    <path fill="none" stroke="${house}" stroke-width="14" stroke-linecap="round" d="M99 101v33M157 101v33"/>
    <g stroke="${spark}" stroke-width="7.5" stroke-linecap="round" transform="translate(128 121)">
      <line x1="0" y1="-15" x2="0" y2="15"/>
      <line x1="-15" y1="0" x2="15" y2="0"/>
    </g>
    <circle cx="128" cy="121" r="8.5" fill="${beacon}"/>
    <path fill="${kBack}" d="M52 122c2 46 34 86 76 103 24-10 47-27 62-49-32 16-86 11-118-32-6-9-13-18-20-22Z"/>
    <path fill="${kFront}" d="M204 122c-2 46-34 86-76 103-26-11-50-29-65-52 34 19 92 14 121-29 6-9 13-18 20-22Z"/>
    <path fill="none" stroke="${PALETTE.cream}" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="1 18" opacity="0.9" d="M78 184c26 17 70 16 100-14"/>
  </svg>`;
}

async function loadBestFont() {
  const candidates = [
    { family: 'Outfit', style: 'Bold' },
    { family: 'Outfit', style: 'Regular' },
    { family: 'Inter', style: 'Bold' },
    { family: 'Inter', style: 'Regular' },
  ];
  let bold = { family: 'Inter', style: 'Bold' };
  let regular = { family: 'Inter', style: 'Regular' };
  for (const f of candidates) {
    try {
      await figma.loadFontAsync(f);
      if (f.family === 'Outfit' && f.style === 'Bold') bold = f;
      if (f.family === 'Outfit' && f.style === 'Regular') regular = f;
      if (f.family === 'Inter' && f.style === 'Bold' && bold.family !== 'Outfit') bold = f;
      if (f.family === 'Inter' && f.style === 'Regular' && regular.family !== 'Outfit') regular = f;
    } catch (_) {}
  }
  return { bold, regular };
}

function makeText(parent, { text, x, y, size, color, font, letterSpacing = 0 }) {
  const node = figma.createText();
  node.fontName = font;
  node.characters = text;
  node.fontSize = size;
  node.fills = solid(color);
  if (letterSpacing) node.letterSpacing = { value: letterSpacing, unit: 'PERCENT' };
  node.x = x;
  node.y = y;
  parent.appendChild(node);
  return node;
}

function makeCard(parent, { name, x, y, w, h, fill, radius = 24, stroke }) {
  const frame = figma.createFrame();
  frame.name = name;
  frame.resize(w, h);
  frame.x = x;
  frame.y = y;
  frame.cornerRadius = radius;
  frame.fills = solid(fill);
  frame.clipsContent = true;
  if (stroke) {
    frame.strokes = solid(stroke);
    frame.strokeWeight = 1;
  }
  parent.appendChild(frame);
  return frame;
}

function placeSvg(parent, name, svg, x, y, size) {
  const node = figma.createNodeFromSvg(svg);
  node.name = name;
  const scale = size / 256;
  if (typeof node.rescale === 'function') node.rescale(scale);
  else node.resize(size, size);
  node.x = x;
  node.y = y;
  parent.appendChild(node);
  return node;
}

async function run() {
  const fonts = await loadBestFont();
  const page = figma.createPage();
  page.name = 'Project Aanch · Dark & Light Logos';
  await figma.setCurrentPageAsync(page);

  const sheet = makeCard(page, {
    name: 'Brand Sheet · Project Aanch (Dark & Light)',
    x: 0,
    y: 0,
    w: 1440,
    h: 980,
    fill: '#061513',
    radius: 0,
  });

  makeText(sheet, { text: 'PROJECT AANCH · FINALIZED KAMBAL PIN', x: 72, y: 48, size: 13, color: PALETTE.mint, font: fonts.bold, letterSpacing: 14 });
  makeText(sheet, { text: 'Dark & Light Logo Kit', x: 72, y: 74, size: 44, color: PALETTE.cream, font: fonts.bold, letterSpacing: -1.5 });
  makeText(sheet, { text: 'Dark palette uses Night Pine + Lantern Cream + Safe Mint. Light palette deepens Mint to Emerald (#126B54) for crisp print contrast.', x: 72, y: 130, size: 17, color: PALETTE.mutedDark, font: fonts.regular });

  const panels = [
    { mode: 'dark', x: 72, bg: PALETTE.pine, stroke: '#1e4640', fg: PALETTE.cream, sub: PALETTE.mint, title: 'DARK VERSION · UI & NIGHT SLIDES' },
    { mode: 'light', x: 740, bg: PALETTE.parchment, stroke: PALETTE.creamBorder, fg: PALETTE.pine, sub: PALETTE.emerald, title: 'LIGHT VERSION · PRINT, POSTERS & WHITE SLIDES' },
  ];

  panels.forEach((p) => {
    const card = makeCard(sheet, { name: `Project Aanch · ${p.mode.toUpperCase()}`, x: p.x, y: 192, w: 628, h: 720, fill: p.bg, radius: 28, stroke: p.stroke });
    makeText(card, { text: p.title, x: 40, y: 34, size: 12, color: p.sub, font: fonts.bold, letterSpacing: 12 });
    placeSvg(card, `Logo / ${p.mode} · Hero`, kambalPinSvg({ mode: p.mode }), 184, 80, 260);
    // Horizontal lockup
    placeSvg(card, `Logo / ${p.mode} · Lockup`, kambalPinSvg({ mode: p.mode }), 88, 396, 86);
    makeText(card, { text: 'Project Aanch', x: 194, y: 402, size: 46, color: p.fg, font: fonts.bold, letterSpacing: -1.5 });
    makeText(card, { text: 'Warmth before the fog', x: 196, y: 456, size: 17, color: p.sub, font: fonts.regular });
    // Optical size strip
    makeText(card, { text: 'SCALED LEGIBILITY (OPTICAL SMALL ≤ 40PX)', x: 40, y: 534, size: 11, color: p.sub, font: fonts.bold, letterSpacing: 10 });
    let cx = 56;
    for (const [sz, sm] of [[16, true], [24, true], [32, true], [48, false], [96, false]]) {
      placeSvg(card, `Icon / ${p.mode} · ${sz}px`, kambalPinSvg({ mode: p.mode, small: sm }), cx, 574 + Math.round((96 - sz) / 2), sz);
      makeText(card, { text: `${sz}px`, x: cx + Math.max(0, Math.round((sz - 28) / 2)), y: 678, size: 12, color: p.mode === 'light' ? PALETTE.mutedLight : PALETTE.mutedDark, font: fonts.regular });
      cx += sz + 64;
    }
  });

  figma.viewport.scrollAndZoomIntoView([sheet]);
  figma.notify('Project Aanch Dark & Light logo kit created!');
  figma.closePlugin();
}

run().catch((err) => {
  figma.notify('Logo plugin error: ' + String(err), { error: true });
  figma.closePlugin();
});

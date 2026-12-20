/**
 * Project Aanch / Project Dhup — Kambal Pin Logo & Brand Kit (Figma Plugin)
 *
 * Builds an editable brand board featuring:
 *  - Hero "Kambal Pin" (Option A: open-wall house without floor, wrapped in a kambal)
 *  - Optical small-size icon (16 / 24 / 32 / 40 px — thicker strokes, zero hairline clutter)
 *  - Dark & Light wordmark lockups comparing "Project Aanch" and "Project Dhup"
 *  - Monochrome print/stamp variants
 *  - Visual anatomy row & brand palette swatches
 */

const PALETTE = {
  pine: '#081d1b',
  deepPine: '#0f2d2a',
  cream: '#fff5dc',
  parchment: '#f2e8cd',
  crimson: '#ff5263',
  crimsonDeep: '#cf3348',
  mint: '#86e4b5',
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

function kambalPinSvg({
  bg = PALETTE.pine,
  pin = PALETTE.cream,
  inner = PALETTE.pine,
  house = PALETTE.mint,
  beacon = PALETTE.crimson,
  kambalBack = PALETTE.crimsonDeep,
  kambalFront = PALETTE.crimson,
  spark = PALETTE.cream,
  small = false,
  rounded = true,
}) {
  const radius = small ? 64 : 58;
  const bgRect = bg ? `<rect width="256" height="256" rx="${rounded ? radius : 0}" fill="${bg}"/>` : '';

  if (small) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
      ${bgRect}
      <path fill="${pin}" d="M128 24c-43.08 0-78 34.92-78 78 0 49.4 57.6 91.4 72.4 101.4a9.8 9.8 0 0 0 11.2 0C148.4 193.4 206 151.4 206 102c0-43.08-34.92-78-78-78Z"/>
      <path fill="${inner}" d="M128 48c-29.82 0-54 24.18-54 54 0 33.4 35.6 63.4 49.1 72.8a8.6 8.6 0 0 0 9.8 0C146.4 165.4 182 135.4 182 102c0-29.82-24.18-54-54-54Z"/>
      <path fill="none" stroke="${house}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" d="M88 106l40-32 40 32"/>
      <path fill="none" stroke="${house}" stroke-width="17" stroke-linecap="round" d="M98 101v33M158 101v33"/>
      <circle cx="128" cy="122" r="14" fill="${beacon}"/>
      <path fill="${kambalBack}" d="M48 122c2 48 36 90 80 108 25-10 49-28 65-51-34 18-91 12-124-33-6-10-14-19-21-24Z"/>
      <path fill="${kambalFront}" d="M208 122c-2 48-36 90-80 108-27-12-52-30-68-54 35 19 95 14 126-30 7-9 15-19 22-24Z"/>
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
    <path fill="${kambalBack}" d="M52 122c2 46 34 86 76 103 24-10 47-27 62-49-32 16-86 11-118-32-6-9-13-18-20-22Z"/>
    <path fill="${kambalFront}" d="M204 122c-2 46-34 86-76 103-26-11-50-29-65-52 34 19 92 14 121-29 6-9 13-18 20-22Z"/>
    <path fill="none" stroke="${spark}" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="1 18" opacity="0.88" d="M78 184c26 17 70 16 100-14"/>
  </svg>`;
}

async function loadBestFont() {
  const candidates = [
    { family: 'Outfit', style: 'Bold' },
    { family: 'Outfit', style: 'SemiBold' },
    { family: 'Outfit', style: 'Regular' },
    { family: 'Inter', style: 'Bold' },
    { family: 'Inter', style: 'Regular' },
  ];
  let bold = { family: 'Inter', style: 'Bold' };
  let regular = { family: 'Inter', style: 'Regular' };
  for (const f of candidates) {
    try {
      await figma.loadFontAsync(f);
      if (f.family === 'Outfit' && (f.style === 'Bold' || f.style === 'SemiBold')) bold = f;
      if (f.family === 'Outfit' && f.style === 'Regular') regular = f;
      if (f.family === 'Inter' && f.style === 'Bold' && bold.family !== 'Outfit') bold = f;
      if (f.family === 'Inter' && f.style === 'Regular' && regular.family !== 'Outfit') regular = f;
    } catch (_) {
      // Fallback gracefully when Outfit isn't installed locally.
    }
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
  // IMPORTANT: Use rescale() instead of resize() so strokeWeight, cornerRadius,
  // and dashPattern scale proportionally down to 16px without bloating!
  const scale = size / 256;
  if (typeof node.rescale === 'function') {
    node.rescale(scale);
  } else {
    node.resize(size, size);
  }
  node.x = x;
  node.y = y;
  parent.appendChild(node);
  return node;
}

async function run() {
  const fonts = await loadBestFont();
  const page = figma.createPage();
  page.name = 'Project Aanch / Dhup · Logo Kit';
  await figma.setCurrentPageAsync(page);

  const sheet = makeCard(page, {
    name: 'Brand Sheet · Kambal Pin',
    x: 0,
    y: 0,
    w: 1440,
    h: 1260,
    fill: '#061513',
    radius: 0,
  });

  makeText(sheet, {
    text: 'PROJECT AANCH  /  PROJECT DHUP  ·  FINAL LOGO DIRECTION',
    x: 72,
    y: 50,
    size: 13,
    color: PALETTE.mint,
    font: fonts.bold,
    letterSpacing: 14,
  });
  makeText(sheet, {
    text: 'The Kambal Pin — Open House',
    x: 72,
    y: 76,
    size: 44,
    color: PALETTE.cream,
    font: fonts.bold,
    letterSpacing: -1.5,
  });
  makeText(sheet, {
    text: 'Open-wall shelter (no floor) inside a location pin, warmly wrapped in a folded crimson kambal — plus an optically tuned favicon.',
    x: 72,
    y: 134,
    size: 17,
    color: PALETTE.mutedDark,
    font: fonts.regular,
  });

  // Hero Primary Mark
  const hero = makeCard(sheet, {
    name: 'Primary App Icon · Kambal Pin',
    x: 72,
    y: 192,
    w: 420,
    h: 420,
    fill: PALETTE.deepPine,
    radius: 28,
    stroke: PALETTE.mint,
  });
  placeSvg(hero, 'Logo / Kambal Pin (Hero)', kambalPinSvg({}), 66, 56, 288);
  makeText(hero, {
    text: 'HERO MARK · ≥ 48PX · SVG / PNG EXPORT',
    x: 68,
    y: 368,
    size: 12,
    color: PALETTE.mutedDark,
    font: fonts.bold,
    letterSpacing: 10,
  });

  // Name Comparison: Project Aanch vs Project Dhup (Dark + Light)
  const lockups = [
    { name: 'Project Aanch', sub: 'Warmth before the fog  ·  Verified winter relief', bg: PALETTE.pine, fg: PALETTE.cream, subFg: PALETTE.mint, stroke: '#1e4640', y: 192, light: false },
    { name: 'Project Dhup', sub: 'Warmth before the fog  ·  Verified winter relief', bg: PALETTE.parchment, fg: PALETTE.pine, subFg: PALETTE.mutedLight, stroke: null, y: 414, light: true },
  ];
  lockups.forEach((l) => {
    const card = makeCard(sheet, {
      name: `Lockup · ${l.name}`,
      x: 528,
      y: l.y,
      w: 840,
      h: 198,
      fill: l.bg,
      radius: 28,
      stroke: l.stroke,
    });
    placeSvg(card, `Mark / ${l.name}`, kambalPinSvg({ bg: l.light ? PALETTE.pine : null, rounded: l.light }), 46, 37, 124);
    makeText(card, { text: l.name, x: 196, y: 54, size: 54, color: l.fg, font: fonts.bold, letterSpacing: -1.5 });
    makeText(card, { text: l.sub, x: 198, y: 122, size: 18, color: l.subFg, font: fonts.regular });
  });

  // Row 2: Optical Small-Size Fix + Monochrome
  const scaleCard = makeCard(sheet, {
    name: 'Optical Small Sizes · 16px to 96px',
    x: 72,
    y: 650,
    w: 716,
    h: 224,
    fill: PALETTE.deepPine,
    radius: 24,
    stroke: '#1e4640',
  });
  makeText(scaleCard, {
    text: 'OPTICAL SMALL-SIZE FIX · BOLD STROKES BELOW 48PX',
    x: 32,
    y: 26,
    size: 12,
    color: PALETTE.mint,
    font: fonts.bold,
    letterSpacing: 10,
  });
  let cx = 48;
  for (const [sz, isSmall] of [[16, true], [24, true], [32, true], [48, false], [96, false]]) {
    placeSvg(scaleCard, `Icon / ${sz}px${isSmall ? ' (optical)' : ''}`, kambalPinSvg({ small: isSmall }), cx, 66 + Math.round((96 - sz) / 2), sz);
    makeText(scaleCard, {
      text: `${sz}px${isSmall ? '*' : ''}`,
      x: cx + Math.max(0, Math.round((sz - 30) / 2)),
      y: 176,
      size: 12,
      color: PALETTE.mutedDark,
      font: fonts.regular,
    });
    cx += sz + 72;
  }

  const monoCard = makeCard(sheet, {
    name: 'Monochrome · Print & Stamps',
    x: 820,
    y: 650,
    w: 548,
    h: 224,
    fill: PALETTE.deepPine,
    radius: 24,
    stroke: '#1e4640',
  });
  makeText(monoCard, {
    text: 'MONOCHROME · POSTERS & STAMPS',
    x: 32,
    y: 26,
    size: 12,
    color: PALETTE.mint,
    font: fonts.bold,
    letterSpacing: 10,
  });
  const monoW = makeCard(monoCard, { name: 'Mono · White on Pine', x: 32, y: 64, w: 230, h: 124, fill: PALETTE.pine, radius: 16 });
  placeSvg(monoW, 'Mono White', kambalPinSvg({ bg: null, pin: PALETTE.white, inner: PALETTE.pine, house: PALETTE.white, beacon: PALETTE.white, kambalBack: '#b8c4c2', kambalFront: PALETTE.white, small: true }), 67, 14, 96);
  const monoB = makeCard(monoCard, { name: 'Mono · Black on White', x: 286, y: 64, w: 230, h: 124, fill: PALETTE.white, radius: 16 });
  placeSvg(monoB, 'Mono Black', kambalPinSvg({ bg: null, pin: PALETTE.black, inner: PALETTE.white, house: PALETTE.black, beacon: PALETTE.black, kambalBack: '#4a4a4a', kambalFront: PALETTE.black, small: true }), 67, 14, 96);

  // Row 3: Alternate Dark/Light swaps for the two names
  makeText(sheet, {
    text: 'NAME SWAP CHECK · BOTH ON DARK & LIGHT',
    x: 72,
    y: 912,
    size: 13,
    color: PALETTE.mint,
    font: fonts.bold,
    letterSpacing: 12,
  });
  const swaps = [
    { label: 'Project Dhup', bg: PALETTE.pine, fg: PALETTE.cream, subFg: PALETTE.mint, light: false, x: 72 },
    { label: 'Project Aanch', bg: PALETTE.parchment, fg: PALETTE.pine, subFg: PALETTE.mutedLight, light: true, x: 736 },
  ];
  swaps.forEach((sw) => {
    const c = makeCard(sheet, { name: `Swap · ${sw.label}`, x: sw.x, y: 944, w: 632, h: 124, fill: sw.bg, radius: 22, stroke: sw.light ? null : '#1e4640' });
    placeSvg(c, `Mini / ${sw.label}`, kambalPinSvg({ bg: sw.light ? PALETTE.pine : null, rounded: sw.light }), 28, 22, 80);
    makeText(c, { text: sw.label, x: 126, y: 28, size: 36, color: sw.fg, font: fonts.bold, letterSpacing: -1.2 });
    makeText(c, { text: 'Warmth before the fog', x: 128, y: 74, size: 15, color: sw.subFg, font: fonts.regular });
  });

  // Row 4: Palette swatches
  const swatches = [
    ['Night Pine', PALETTE.pine],
    ['Lantern Cream', PALETTE.cream],
    ['Kambal Crimson', PALETTE.crimson],
    ['Shelter Mint', PALETTE.mint],
    ['Poster Parchment', PALETTE.parchment],
  ];
  swatches.forEach(([label, hex], idx) => {
    const box = makeCard(sheet, { name: `Swatch · ${label}`, x: 72 + idx * 266, y: 1118, w: 238, h: 80, fill: PALETTE.deepPine, radius: 16, stroke: '#1e4640' });
    makeCard(box, { name: hex, x: 14, y: 12, w: 56, h: 56, fill: hex, radius: 12, stroke: '#2c534c' });
    makeText(box, { text: label, x: 84, y: 20, size: 15, color: PALETTE.cream, font: fonts.bold });
    makeText(box, { text: hex.toUpperCase(), x: 84, y: 44, size: 13, color: PALETTE.mutedDark, font: fonts.regular });
  });

  figma.viewport.scrollAndZoomIntoView([sheet]);
  figma.notify('Kambal Pin logo kit ready (Project Aanch / Project Dhup)!');
  figma.closePlugin();
}

run().catch((err) => {
  figma.notify('Logo plugin error: ' + String(err), { error: true });
  figma.closePlugin();
});

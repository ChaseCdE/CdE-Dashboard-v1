// Downloads for chart cards: the chart as a PNG (with title, units and source) and the data
// shown as CSV. CSV uses ";" and decimal comma so it opens correctly in Excel configured for
// Spanish, with a UTF-8 BOM for accents. No values are computed here: the CSV holds exactly
// the numbers plotted (or, for tables, the raw value behind each formatted cell).
import { COLORS, PLOTLY, IMG_ROOT } from './config.js';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function slug(s) {
  return String(s || 'grafico').replace(/€/g, 'eur').normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'grafico';
}

function today() { return new Date().toISOString().slice(0, 10); }

export function fileName(title, ext) { return `${slug(title)}_${today()}.${ext}`; }

function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return '';
    return String(Math.round(v * 1e4) / 1e4).replace('.', ',');
  }
  const s = String(v).replace(/<br\s*\/?>/gi, ' ');
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows) {
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

function save(href, name) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}

function saveText(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  save(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Title, subtitle, footer text of a card, read at click time (they change with toggles). */
export function cardMeta(card) {
  const q = (sel) => { const n = card.querySelector(sel); return n && !n.hidden ? n.textContent.trim() : ''; };
  const foot = card.querySelector('.card-foot');
  return {
    title: q('.card-title'),
    subtitle: q('.card-sub'),
    // Footer without the stale badge text, separators normalised.
    source: foot ? [...foot.childNodes].filter((n) => !(n.classList && n.classList.contains('badge')))
      .map((n) => n.textContent.trim()).filter(Boolean).join(' ').replace(/\s*·\s*/g, ' · ') : '',
  };
}

export function metaRows(meta, extra = []) {
  return [
    [],
    ['Título', meta.title],
    ...(meta.subtitle ? [['Unidades y notas', meta.subtitle]] : []),
    ...(meta.source ? [['Fuente', meta.source.replace(/^Fuente:\s*/, '')]] : []),
    ...extra,
    ['Descargado de', location.href.split('#')[0]],
    ['Fecha de descarga', today()],
    ['Elaboración', 'Círculo de Empresarios, «La economía en datos»'],
  ];
}

/** CSV of the traces currently drawn in a Plotly element (respects toggles, ranges, rebasing). */
export function plotCsv(gd, meta) {
  const traces = (gd.data || []).filter((t) => t.visible !== false && (t.x || t.y || t.values));
  const cols = traces.map((t, i) => {
    const horizontal = t.orientation === 'h';
    const pie = t.type === 'pie';
    const xs = (pie ? t.labels : horizontal ? t.y : t.x) || [];
    const ys = (pie ? t.values : horizontal ? t.x : t.y) || [];
    return { name: String(t.name || `Serie ${i + 1}`).replace(/<br\s*\/?>/gi, ' '), map: new Map(xs.map((x, k) => [x, ys[k]])), xs };
  });
  const allX = cols.flatMap((c) => c.xs);
  const kind = allX.length && allX.every((x) => typeof x === 'string' && ISO.test(x)) ? 'date'
    : allX.every((x) => typeof x === 'number') ? 'number' : 'category';
  let keys = [...new Set(allX)];
  if (kind === 'date') keys.sort();
  else if (kind === 'number') keys.sort((a, b) => a - b);
  const xHead = kind === 'date' ? 'Fecha (inicio del periodo)' : kind === 'number' ? (meta.xLabel || 'Eje horizontal') : 'Categoría';
  const seen = new Map();
  const head = [xHead, ...cols.map((c) => { const n = seen.get(c.name) || 0; seen.set(c.name, n + 1); return n ? `${c.name} (${n + 1})` : c.name; })];
  const rows = [head, ...keys.map((x) => [x, ...cols.map((c) => (c.map.has(x) ? c.map.get(x) : null))])];
  return toCsv([...rows, ...metaRows(meta, [['Periodo', 'El mostrado en el gráfico al descargar (use «Máx» para la serie completa)']])]);
}

/** CSV of an HTML data table; numeric cells use their raw data-value. */
export function tableCsv(table, meta) {
  const rows = [...table.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => {
    const v = c.getAttribute('data-value');
    if (v !== null && v !== '') { const n = Number(v); return Number.isFinite(n) ? n : v; }
    const t = c.textContent.trim();
    return t === '–' ? '' : t;
  }));
  return toCsv([...rows, ...metaRows(meta)]);
}

export function downloadCsv(text, title) {
  saveText(text, fileName(title, 'csv'), 'text/csv;charset=utf-8');
}

// SVG rendered as an image cannot load web fonts, and quoted family names ('Source Sans 3',
// 'Segoe UI') make Plotly's SVG fail to load as an image. Use a plain, universally present stack.
const EXPORT_FONT = 'Arial, Helvetica, sans-serif';

function plainFonts(obj) {
  if (Array.isArray(obj)) { obj.forEach(plainFonts); return obj; }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'family' && typeof v === 'string') obj[k] = EXPORT_FONT;
      else plainFonts(v);
    }
  }
  return obj;
}

/* ------------------------------------------------------------------ PNG export */
// Sized for a Word page: 640 × ~360 layout px drawn at 3× = 1920 px wide, tagged 300 dpi so Word
// inserts it at 16.3 cm (A4 text width). Fonts, lines and markers are scaled to that size so the
// image keeps the proportions of a printed chart instead of a stretched screen chart.
const PNG_W = 640;
const PNG_SCALE = 3;
const PNG_DPI = 300;
const FONT_SCALE = 0.8;          // screen font sizes (13 px base) -> 10.4 px at 640 px wide
const LOGO_H = 19;               // layout px (≈ 4.5 mm on the page)
const FOOT_H = 26;               // band under the x axis for the source line and the logo

const TITLE = { size: 14, line: 18 };      // layout px
const SUB = { size: 10.5, line: 14 };

/**
 * Rows a horizontal legend above the plot will take at export size, so the top margin leaves room
 * for it (Plotly wraps legend items but does not reserve space for a legend anchored above the plot).
 */
function legendRows(ctx, data, legend, maxW) {
  const S = PNG_SCALE;
  const size = ((legend && legend.font && legend.font.size) || 13) * FONT_SCALE;
  ctx.font = `${size * S}px ${EXPORT_FONT}`;
  const items = data.filter((t) => t.showlegend !== false && t.visible !== false && t.name)
    .map((t) => 46 + ctx.measureText(String(t.name).replace(/<br\s*\/?>/gi, ' ')).width / S);
  let rows = items.length ? 1 : 0;
  let x = 0;
  for (const w of items) {
    if (x && x + w > maxW) { rows += 1; x = 0; }
    x += w;
  }
  return Math.max(rows, 1);
}

/** Lines of `text` that fit in `maxW` canvas px with the context's current font. */
function wrapLines(ctx, text, maxW) {
  const lines = [];
  let line = '';
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${w}` : w;
    if (line && ctx.measureText(next).width > maxW) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function scaleFonts(obj) {
  if (Array.isArray(obj)) { obj.forEach(scaleFonts); return obj; }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (/font$/i.test(k) && v && typeof v === 'object' && typeof v.size === 'number') v.size = Math.round(v.size * FONT_SCALE * 10) / 10;
      scaleFonts(v);
    }
  }
  return obj;
}

let logoPromise = null;
/** The Círculo logo for a white background: the site's header logo with its white text in navy. */
function exportLogo() {
  if (!logoPromise) {
    logoPromise = fetch(IMG_ROOT + 'logo-circulo-50.svg').then((r) => {
      if (!r.ok) throw new Error(`logo ${r.status}`);
      return r.text();
    }).then((svg) => new Promise((resolve, reject) => {
      const vb = /viewBox="([\d.\s-]+)"/.exec(svg);
      const [, , vw, vh] = vb ? vb[1].trim().split(/\s+/).map(Number) : [0, 0, 755, 206];
      const src = svg.replace(/fill:\s*#fff(fff)?\b/gi, `fill: ${COLORS.navy}`)
        .replace('<svg ', `<svg width="${vw}" height="${vh}" `);
      const img = new Image();
      img.onload = () => resolve({ img, ratio: vw / vh });
      img.onerror = () => reject(new Error('logo image'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
    }));
    logoPromise.catch(() => { logoPromise = null; });
  }
  return logoPromise;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('chart image'));
    img.src = src;
  });
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/** PNG blob with a pHYs chunk (pixels per metre) so Word and others size it at `dpi`. */
async function withDpi(blob, dpi) {
  const src = new Uint8Array(await blob.arrayBuffer());
  const ppm = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const dv = new DataView(chunk.buffer);
  dv.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4);           // "pHYs"
  dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;   // unit: metre
  dv.setUint32(17, crc32(chunk.subarray(4, 17)));
  const ihdrEnd = 8 + 25;                            // signature + IHDR (13 data bytes + 12)
  const out = new Uint8Array(src.length + chunk.length);
  out.set(src.subarray(0, ihdrEnd), 0);
  out.set(chunk, ihdrEnd);
  out.set(src.subarray(ihdrEnd), ihdrEnd + chunk.length);
  return new Blob([out], { type: 'image/png' });
}

/**
 * PNG of a chart for documents: title, subtitle, source and the Círculo logo (bottom right, outside
 * the plot area), at Word text width. Rendered off-screen so the page's chart is not touched.
 */
export async function downloadPng(Plotly, gd, meta) {
  const W = PNG_W;
  const src = JSON.parse(JSON.stringify(gd.layout || {}));
  const m = src.margin || {};
  // Tall charts (many bars, horizontal bars) keep more height; time series get a 16:9-like plot.
  const ratio = gd.clientWidth ? gd.clientHeight / gd.clientWidth : 0.56;
  const plotH = ratio > 0.8 ? Math.round(Math.min(480, W * ratio * 0.7)) : 250;
  // Title and subtitle are drawn on the canvas (below), wrapped to the image width; measure them first.
  const S = PNG_SCALE;
  const canvas = document.createElement('canvas');
  canvas.width = W * S;
  const ctx = canvas.getContext('2d');
  const textW = (W - 20) * S;
  ctx.font = `bold ${TITLE.size * S}px ${EXPORT_FONT}`;
  const titleLines = wrapLines(ctx, meta.title || '', textW);
  ctx.font = `${SUB.size * S}px ${EXPORT_FONT}`;
  const subLines = meta.subtitle ? wrapLines(ctx, meta.subtitle, textW) : [];
  const head = 10 + titleLines.length * TITLE.line + subLines.length * SUB.line + 4;
  const legend = src.showlegend && (src.legend || {}).orientation === 'h' && (src.legend || {}).yanchor === 'bottom';
  const top = head + (legend ? legendRows(ctx, gd.data || [], src.legend, W - 20) * 21 + 12 : 10);
  const bottom = FOOT_H + 24;     // footer band + room for the x tick labels
  const H = plotH + top + bottom;
  const layout = {
    ...src,
    width: W, height: H, autosize: false,
    paper_bgcolor: '#FFFFFF', plot_bgcolor: '#FFFFFF',
    margin: { ...m, l: Math.max(m.l || 0, 8), r: Math.round(Math.max(m.r || 0, 12) * FONT_SCALE), t: top, b: (m.b || 8) + bottom, pad: 3 },
    title: { text: '' },
    font: { ...(src.font || {}), family: EXPORT_FONT },
  };
  // Legend, axes and annotations copied from the screen chart get the same scale as everything else.
  scaleFonts({ legend: layout.legend, xaxis: layout.xaxis, yaxis: layout.yaxis, yaxis2: layout.yaxis2, annotations: layout.annotations });
  if (layout.font.size) layout.font.size = Math.round(layout.font.size * FONT_SCALE * 10) / 10;
  plainFonts(layout);
  const data = scaleFonts(plainFonts(JSON.parse(JSON.stringify(gd.data || []))));
  for (const t of data) {
    if (t.marker && typeof t.marker.size === 'number') t.marker.size = Math.max(4, t.marker.size * FONT_SCALE);
    if (t.textfont && typeof t.textfont.size === 'number') t.textfont.size *= FONT_SCALE;
  }
  const tmp = document.createElement('div');
  tmp.style.cssText = `position:fixed;left:-20000px;top:0;width:${W}px;height:${H}px;`;
  document.body.append(tmp);
  let chartUrl;
  try {
    await Plotly.newPlot(tmp, data, layout, { staticPlot: true, displayModeBar: false, locale: PLOTLY.localeName });
    chartUrl = await Plotly.toImage(tmp, { format: 'png', width: W, height: H, scale: PNG_SCALE });
  } finally {
    Plotly.purge(tmp);
    tmp.remove();
  }
  // Source line and logo are drawn on a canvas in the footer band, so their position is exact
  // whatever margins Plotly added for tick labels. Without the logo (not loaded) the chart still downloads.
  canvas.height = H * S;
  ctx.drawImage(await loadImage(chartUrl), 0, 0);
  ctx.textBaseline = 'alphabetic';
  let y = 10 * S;
  ctx.fillStyle = COLORS.navy;
  ctx.font = `bold ${TITLE.size * S}px ${EXPORT_FONT}`;
  for (const l of titleLines) { y += TITLE.line * S; ctx.fillText(l, 10 * S, y - 4 * S); }
  ctx.fillStyle = COLORS.inkSoft;
  ctx.font = `${SUB.size * S}px ${EXPORT_FONT}`;
  for (const l of subLines) { y += SUB.line * S; ctx.fillText(l, 10 * S, y - 3 * S); }
  let logoW = 0;
  try {
    const { img, ratio: lr } = await exportLogo();
    const lh = LOGO_H * S;
    logoW = Math.round(lh * lr);
    ctx.drawImage(img, canvas.width - logoW - 10 * S, canvas.height - lh - 5 * S, logoW, lh);
  } catch (e) { console.warn('[download] logo not drawn:', e.message); }
  if (meta.source) {
    ctx.fillStyle = COLORS.muted;
    ctx.font = `${9.5 * S}px ${EXPORT_FONT}`;
    let text = meta.source;
    const maxW = canvas.width - logoW - 34 * S;
    while (text.length > 10 && ctx.measureText(text).width > maxW) text = text.slice(0, -2).trimEnd() + '…';
    ctx.fillText(text, 10 * S, canvas.height - 10 * S);
  }
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const out = await withDpi(blob, PNG_DPI);
  const url = URL.createObjectURL(out);
  save(url, fileName(meta.title, 'png'));
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

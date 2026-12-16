// Índice de series: every dataset on the site, with search and filters, its source table and a
// CSV of the full dataset. Data: site/data/catalog.json, written by the pipeline (src/export/catalog.py).
import { DATA_ROOT } from './config.js';
import { loadDataset } from './data.js';
import { fmtPeriod, unitText } from './format.js';
import { toCsv, metaRows, downloadCsv } from './download.js';

const FREQ = { D: 'Diaria', W: 'Semanal', M: 'Mensual', Q: 'Trimestral', A: 'Anual', X: 'Sin dimensión temporal' };
const FREQ_ORDER = ['D', 'W', 'M', 'Q', 'A', 'X'];
const MAX_SERIES = 12;   // series labels shown before "y N más"

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}

const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function haystack(d) {
  return fold([d.id, d.title_es, d.description_es, d.source.name, d.source.dataset,
    ...d.series.map((s) => s.label_es), ...d.fields.map((f) => f.label_es)].join(' '));
}

function periodText(d) {
  if (d.frequency === 'X') return d.last_observation ? `Dato de ${fmtPeriod(d.last_observation, 'D')}` : '';
  const a = d.first_observation ? fmtPeriod(d.first_observation, d.frequency) : '–';
  return `${a} – ${fmtPeriod(d.last_observation, d.frequency)}`;
}

/** Field notes without repeats, also dropping a note already contained in a longer one. */
function uniqueNotes(fields) {
  const all = [...new Set(fields.map((f) => f.note_es).filter(Boolean))];
  return all.filter((n) => !all.some((m) => m !== n && m.includes(n)));
}

function fieldText(f) {
  const u = unitText(f);
  return u && u !== f.label_es ? `${f.label_es} (${u})` : f.label_es;
}

/** CSV of the whole dataset: one column per series and field, as published (no values computed). */
async function downloadDataset(d, btn) {
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Preparando…';
  try {
    const ds = await loadDataset(d.id);
    const one = ds.series.length === 1;
    const head = [ds.frequency === 'X' ? 'Categoría' : 'Fecha (inicio del periodo)'];
    const cols = [];
    ds.series.forEach((s) => ds.fields.forEach((f, j) => {
      head.push(one ? fieldText(f) : `${s.label_es} · ${fieldText(f)}`);
      cols.push({ map: new Map(s.data.map((row) => [row[0], row[j + 1]])) });
    }));
    const keys = [...new Set(ds.series.flatMap((s) => s.data.map((row) => row[0])))];
    if (ds.frequency !== 'X') keys.sort();
    const rows = [head, ...keys.map((x) => [x, ...cols.map((c) => (c.map.has(x) ? c.map.get(x) : null))])];
    const notes = uniqueNotes(ds.fields);
    const meta = { title: ds.title_es,
      source: `${ds.source.name}${ds.source.dataset ? `, ${ds.source.dataset}` : ''}${ds.source.url ? ` (${ds.source.url})` : ''}` };
    downloadCsv(toCsv([...rows, ...metaRows(meta, [...(ds.description_es ? [['Descripción', ds.description_es]] : []), ...notes.map((n) => ['Nota', n]), ['Identificador', ds.id]])]), ds.title_es);
    btn.textContent = label;
  } catch (err) {
    btn.textContent = 'No se pudo descargar';
  } finally {
    btn.disabled = false;
  }
}

function item(d) {
  const shown = d.series.slice(0, MAX_SERIES).map((s) => s.label_es);
  const more = d.series.length - shown.length;
  const notes = uniqueNotes(d.fields);
  const btn = h('button', { type: 'button', class: 'range-btn idx-dl', text: 'Descargar CSV' });
  btn.addEventListener('click', () => downloadDataset(d, btn));
  return h('li', { class: 'idx-item' },
    h('details', {},
      h('summary', {},
        h('span', { class: 'idx-title', text: d.title_es }),
        h('span', { class: 'cal-src', 'data-src': d.source.name, text: d.source.name }),
        h('span', { class: 'idx-freq', text: FREQ[d.frequency] || d.frequency }),
        h('span', { class: 'idx-period', text: periodText(d) })),
      h('div', { class: 'idx-body' },
        d.description_es ? h('p', { class: 'idx-desc', text: d.description_es }) : null,
        h('dl', { class: 'idx-meta' },
          h('dt', { text: d.series.length === 1 ? 'Serie' : `Series (${d.series.length})` }),
          h('dd', { text: shown.join(' · ') + (more > 0 ? ` y ${more} más` : '') }),
          h('dt', { text: 'Indicadores' }),
          h('dd', { text: d.fields.map(fieldText).join(' · ') }),
          notes.length ? h('dt', { text: 'Notas' }) : null,
          notes.length ? h('dd', { text: notes.join('. ') }) : null,
          h('dt', { text: 'Fuente' }),
          h('dd', {}, d.source.url
            ? h('a', { href: d.source.url, target: '_blank', rel: 'noopener noreferrer',
              text: d.source.name + (d.source.dataset ? `, ${d.source.dataset}` : '') })
            : d.source.name + (d.source.dataset ? `, ${d.source.dataset}` : '')),
          h('dt', { text: 'Identificador' }),
          h('dd', {}, h('code', { text: d.id }))),
        btn)));
}

export async function seriesIndexPage(el) {
  let cat;
  try {
    const r = await fetch(DATA_ROOT + 'catalog.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(`catalog.json ${r.status}`);
    cat = await r.json();
  } catch (err) {
    el.replaceChildren(h('p', { class: 'empty-msg', text: 'No se ha podido cargar el índice de series.' }));
    return;
  }
  const all = cat.datasets.map((d) => ({ d, text: haystack(d) }));
  const sources = [...new Set(cat.datasets.map((d) => d.source.name))];
  const freqs = FREQ_ORDER.filter((f) => cat.datasets.some((d) => d.frequency === f));
  const state = { q: '', source: 'all', freq: 'all' };

  const seg = (opts, key, label) => h('div', { class: 'cal-seg', role: 'group', 'aria-label': label }, opts.map(([v, text]) => {
    const b = h('button', { type: 'button', class: 'range-btn', 'aria-pressed': String(state[key] === v), text });
    b.addEventListener('click', () => { state[key] = v; for (const x of b.parentNode.children) x.setAttribute('aria-pressed', String(x === b)); render(); });
    return b;
  }));
  const search = h('input', { type: 'search', class: 'idx-search', placeholder: 'Buscar (p. ej. paro, IPC, Euríbor)', 'aria-label': 'Buscar series' });
  search.addEventListener('input', () => { state.q = fold(search.value.trim()); render(); });
  const sourceSelect = h('select', { class: 'idx-search idx-source', 'aria-label': 'Fuente' },
    h('option', { value: 'all', text: 'Todas las fuentes' }), sources.map((s) => h('option', { value: s, text: s })));
  sourceSelect.addEventListener('change', () => { state.source = sourceSelect.value; render(); });
  const controls = h('div', { class: 'cal-controls' },
    search,
    sourceSelect,
    seg([['all', 'Todas'], ...freqs.map((f) => [f, FREQ[f]])], 'freq', 'Frecuencia'));
  const count = h('p', { class: 'idx-count', 'aria-live': 'polite' });
  const list = h('div', { class: 'idx-list' });
  const nSeries = cat.datasets.reduce((n, d) => n + d.series.length, 0);
  const foot = h('p', { class: 'cal-foot' },
    `El panel publica ${cat.datasets.length} conjuntos de datos con ${nSeries} series. `,
    'Cada conjunto enlaza con la tabla original de la fuente; «Descargar CSV» descarga el conjunto completo tal como se publica en este panel. ',
    'Los periodos se fechan el primer día del periodo.');
  el.replaceChildren(controls, count, list, foot);

  function render() {
    const words = state.q.split(/\s+/).filter(Boolean);
    const hits = all.filter(({ d, text }) => (state.source === 'all' || d.source.name === state.source)
      && (state.freq === 'all' || d.frequency === state.freq) && words.every((w) => text.includes(w))).map((x) => x.d);
    count.textContent = hits.length === cat.datasets.length
      ? `${hits.length} conjuntos de datos`
      : `${hits.length} de ${cat.datasets.length} conjuntos de datos`;
    if (!hits.length) { list.replaceChildren(h('p', { class: 'empty-msg', text: 'No hay series con estos filtros.' })); return; }
    const groups = new Map();
    for (const d of hits) {
      if (!groups.has(d.source.name)) groups.set(d.source.name, []);
      groups.get(d.source.name).push(d);
    }
    list.replaceChildren(...[...groups].map(([src, ds]) => h('section', { class: 'idx-group' },
      h('h3', { class: 'cal-week-title', text: `${src} (${ds.length})` }),
      h('ul', { class: 'idx-items' }, ds.map(item)))));
  }
  render();
}

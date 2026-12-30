import type { Flowchart, Node } from '../models/types';
import { caption, indexGraph, kindOf, kinds, lines } from './graph';
import { height, topLeft, width, wrap, rowHeight, optionHeight, makeRoom, routeEdge } from './layout';

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const palette = {
  condition: '#018765',
  action: '#6645bd',
  present: '#b26013',
  root: '#00886d',
  passage: '#5148af',
  choiceFlag: '#a5600a',
  jump: '#007798',
  end: '#bb4962',
  option: '#a5600a',
};
export function picture(chart: Flowchart) {
  // Filter before layout so both PNG and SVG omit notes, including legacy comment nodes.
  const nodes = chart.nodes.map(n => ({
    ...n,
    folded: false,
    rows: n.tag === 'comment' ? [] : n.rows?.filter(r => r.kind !== 'comment'),
    text: n.tag === 'comment' ? '' : n.text,
  }));
  const g = indexGraph(makeRoom({ ...chart, nodes }));
  const bounds = g.cards.map((n) => ({ ...topLeft(n), w: width(n), h: height(n, g) }));
  const x = Math.min(...bounds.map((b) => b.x)) - 70,
    y = Math.min(...bounds.map((b) => b.y)) - 80;
  const w = Math.ceil(Math.max(...bounds.map((b) => b.x + b.w)) - x + 100);
  const h = Math.ceil(Math.max(...bounds.map((b) => b.y + b.h)) - y + 80);
  const text = (x: number, y: number, value: string, color = '#24293d', bold = false) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" fill="' +
    color +
    '" font-weight="' +
    (bold ? 600 : 400) +
    '">' +
    esc(value) +
    '</text>';
  const points = new Map<string, { x: number; y: number; side: boolean }>();
  function card(n: Node) {
    const { x, y } = topLeft(n),
      w = width(n),
      h = height(n, g),
      kind = kindOf(n);
    const tint = palette[kind];
    points.set(n.id, { x: x + w / 2, y: y + h, side: false });
    let result =
      '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      w +
      '" height="' +
      h +
      '" rx="12" fill="white" stroke="#c3c7de"/>';
    result += text(x + 17, y + 28, wrap(caption(n), w === 350 ? 42 : 18)[0], tint, true);
    let top = y + 46;
    const rows = lines(n);
    for (const row of rows) {
      const who = row.kind === 'dialogue' ? row.actor || '旁白' : kinds[row.kind];
      result += text(x + 14, top + 26, wrap(who, 13)[0], row.kind === 'stage' ? '#985219' : tint, true);
      wrap(row.text, 26).forEach((s, i) => (result += text(x + 120, top + 26 + i * 22, s)));
      top += rowHeight(row);
    }
    if (rows.length) top += 40;
    for (const [i, o] of g.options(n).entries()) {
      points.set(o.id, { x: x + w, y: top + optionHeight(o.text) / 2, side: true });
      result += text(x + 18, top + 26, String(i + 1), '#a5600a', true);
      wrap(o.text, 30).forEach((s, j) => (result += text(x + 46, top + 26 + j * 22, s)));
      if (n.tag !== 'present' && !g.edges.some(e=>e.sourceNodeId===o.id)) result += text(x + w - 50, top + 26, '结束', '#bb4962');
      top += optionHeight(o.text);
    }
    return result;
  }
  const cards = g.cards.map(card).join('');
  const edges = g.edges
    .map((e) => {
      const a = points.get(e.sourceNodeId)!,
        dest = g.all.get(e.targetNodeId)!;
      const b = { x: dest.position.x, y: topLeft(dest).y - 4 };
      const color = /^#[0-9a-f]{3,8}$/i.test(e.color ?? '') ? e.color : '#858eac';
      const d =
        routeEdge(g, e.sourceNodeId, a, b)?.d ??
        'M ' +
          a.x +
          ' ' +
          a.y +
          ' C ' +
          (a.x + (a.side ? 80 : 0)) +
          ' ' +
          (a.y + (a.side ? 0 : 58)) +
          ' ' +
          b.x +
          ' ' +
          (b.y - 58) +
          ' ' +
          b.x +
          ' ' +
          b.y;
      return '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2" marker-end="url(#tip)"/>';
    })
    .join('');
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="' +
    [x, y, w, h].join(' ') +
    '" font-size="14" font-family="PingFang SC, Microsoft YaHei, sans-serif">' +
    '<defs><marker id="tip" orient="auto" markerWidth="6" markerHeight="6" refX="5" refY="3"><path d="M0 0 L6 3 L0 6Z" fill="#858eac"/></marker></defs>' +
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    h +
    '" fill="#f6f7fc"/>' +
    edges +
    cards +
    '</svg>';
  return { w, h, svg };
}

export async function exportPicture(chart: Flowchart, format: 'svg' | 'png') {
  const { w, h, svg } = picture(chart);
  let data = svg;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    if (format === 'png') {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      const ratio = Math.min(2, 16000 / w, 16000 / h, Math.sqrt(32_000_000 / w / h));
      canvas.width = Math.ceil(w * ratio);
      canvas.height = Math.ceil(h * ratio);
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      data = canvas.toDataURL('image/png');
      if (!data.startsWith('data:image/png')) throw Error('画布过大，请改用 SVG');
    }
    const name = (chart.plot.title.replace(/[\\/:*?"<>|]/g, '_') || '流程图') + '.' + format;
    if (window.electronAPI) await window.electronAPI.exportImage(data, format, name);
    else {
      const a = document.createElement('a');
      a.href = format === 'png' ? data : url;
      a.download = name;
      a.click();
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

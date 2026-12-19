import type { Flowchart, Node, Position, Row } from '../models/types';
import { indexGraph, lines, type GraphIndex } from './graph';

export const WIDTH = 350;
export const topLeft = (n: Node) => ({ x: n.position.x - width(n) / 2, y: n.position.y - n.size.height / 2 });
export const width = (n: Node) => (n.tag === 'root' && !n.optionOrder ? 196 : n.tag === 'end' ? 172 : WIDTH);
export function wrap(text: string, units: number) {
  const result: string[] = [];
  for (const part of text.split('\n')) {
    let current = '',
      length = 0;
    for (const ch of Array.from(part)) {
      const l = ch.charCodeAt(0) > 255 || /[WM@]/.test(ch) ? 2 : 1;
      if (length + l > units) {
        result.push(current);
        current = '';
        length = 0;
      }
      current += ch;
      length += l;
    }
    result.push(current);
  }
  return result;
}
export const rowHeight = (r: Row) => Math.max(1, wrap(r.text, 26).length) * 22 + 22;
export const optionHeight = (text: string) => Math.max(1, wrap(text, 30).length) * 22 + 24;
export function height(n: Node, g: GraphIndex) {
  if (n.tag === 'end' || (n.tag === 'root' && !n.optionOrder)) return 56;
  const rows = lines(n);
  const options = g.options(n);
  const body = rows.length ? (n.folded ? 46 : rows.reduce((sum, r) => sum + rowHeight(r), 0) + 40) : 0;
  const choice =
    options.length || n.tag === 'choiceFlag' ? options.reduce((sum, r) => sum + optionHeight(r.text), 0) + 40 : 0;
  return 46 + body + choice + (body || choice ? 0 : 50);
}
export function below(n: Node, g: GraphIndex, dx = 0): Position {
  return { x: n.position.x + dx, y: topLeft(n).y + height(n, g) + 136 };
}

export function splitPosition(n: Node, g: GraphIndex, at: number) {
  return below({ ...n, rows: lines(n).slice(0, at), optionOrder: undefined }, g);
}

// Keep a fixed top edge when a passage grows. Only push cards in the same column.
export function makeRoom(chart: Flowchart, previous?: Flowchart) {
  const g = indexGraph(chart);
  const before = previous && indexGraph(previous);
  // Never relayout manually placed cards for a rename or a wire change.
  const growing = new Set(
    g.cards
      .filter((n) => {
        const old = before?.all.get(n.id);
        return !before || !old || height(n, g) > height(old, before);
      })
      .map((n) => n.id)
  );
  if (!growing.size) return chart;
  const boxes: { page?: string; moved: boolean; x: number; y: number; right: number; bottom: number }[] = [];
  const positions = new Map<string, Position>();
  for (const n of [...g.cards].sort((a, b) => topLeft(a).y - topLeft(b).y)) {
    const { x, y } = topLeft(n);
    let next = y;
    for (const box of boxes) {
      if (box.page !== n.graphId) continue;
      if (!box.moved && !growing.has(n.id) && next === y) continue;
      if (x + width(n) + 12 > box.x && x < box.right + 12 && next < box.bottom + 24) next = box.bottom + 65;
    }
    boxes.push({
      page: n.graphId,
      moved: next !== y || growing.has(n.id),
      x,
      y: next,
      right: x + width(n),
      bottom: next + height(n, g),
    });
    if (next !== y) positions.set(n.id, { x: n.position.x, y: next + n.size.height / 2 });
  }
  return positions.size
    ? {
        ...chart,
        nodes: chart.nodes.map((n) => (positions.has(n.id) ? { ...n, position: positions.get(n.id)! } : n)),
      }
    : chart;
}

export function arrange(c: Flowchart) {
  const g = indexGraph(c);
  const levels = new Map<string, number>([[g.cards.find((n) => n.tag === 'root')!.id, 0]]);
  for (const [id, level] of levels)
    for (const edge of g.edges) {
      if (g.parent(edge.sourceNodeId) === id && !levels.has(edge.targetNodeId))
        levels.set(edge.targetNodeId, level + 1);
    }
  const ranks = new Map<number, Node[]>();
  const last = Math.max(...levels.values()) + 1;
  for (const n of g.cards) {
    const level = levels.get(n.id) ?? last;
    const rank = ranks.get(level) ?? [];
    rank.push(n);
    ranks.set(level, rank);
  }
  let y = 48;
  const positions = new Map<string, Position>();
  for (const [, rank] of [...ranks].sort((a, b) => a[0] - b[0])) {
    rank.forEach((n, i) =>
      positions.set(n.id, { x: 400 + (i - (rank.length - 1) / 2) * (WIDTH + 60), y: y + n.size.height / 2 })
    );
    y += Math.max(...rank.map((n) => height(n, g))) + 96;
  }
  return { ...c, nodes: c.nodes.map((n) => (positions.has(n.id) ? { ...n, position: positions.get(n.id)! } : n)) };
}

/** Send returning edges around both cards. The insertion button uses the outer lane. */
function returnPath(a: Position, b: Position, side: boolean) {
  const right = Math.max(a.x + (side ? 0 : WIDTH / 2), b.x + WIDTH / 2) + 46;
  const start = side ? 'H ' + (right - 14) : 'v 12 q 0 14 14 14 H ' + (right - 14);
  const d =
    'M ' +
    a.x +
    ' ' +
    a.y +
    ' ' +
    start +
    ' q 14 0 14 -14 V ' +
    (b.y - 14) +
    ' q 0 -14 -14 -14 H ' +
    (b.x + 14) +
    ' q -14 0 -14 14 V ' +
    b.y;
  return { d, x: right, y: (a.y + b.y) / 2 };
}

/** Keep option connections and their insertion buttons outside the writing area. */
export function routeEdge(g: GraphIndex, source: string, a: Position, b: Position) {
  const owner = g.owners.get(source);
  if (b.y <= a.y) return returnPath(a, b, !!owner);
  if (!owner || b.x > a.x) return;
  const card = g.all.get(owner)!;
  const bottom = topLeft(card).y + height(card, g);
  if (b.y - bottom < 40) return;
  const index = card.optionOrder!.indexOf(source);
  const lane = a.x + 36 + Math.min(index, 8) * 7;
  const y = bottom + (b.y - bottom) * (0.3 + (0.4 * index) / card.optionOrder!.length);
  const d = `M ${a.x} ${a.y} H ${lane - 10} q 10 0 10 10 V ${y - 10} q 0 10 -10 10 H ${b.x + 10} q -10 0 -10 10 V ${b.y}`;
  return { d, x: (lane + b.x) / 2, y };
}

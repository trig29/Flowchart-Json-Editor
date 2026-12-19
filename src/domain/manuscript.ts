import { indexGraph, lines, kinds, type GraphIndex } from './graph';
import { destinations, pageId, pages } from './logic';
import type { Flowchart, Node } from '../models/types';

export interface Route {
  start: string;
  choices: Map<string, string>;
}
export function routeTo(g: GraphIndex, target?: string): Route {
  const c = g.chart;
  const start = c.nodes.find((n) => n.tag === 'root' && pageId(c, n) === c.plot.event.entry)!.id;
  const choices = new Map<string, string>();
  if (!target) return { start, choices };
  const next = destinations(c);
  const previous = new Map<string, string>([[start, '']]);
  for (const id of previous.keys()) {
    if (id === target) break;
    for (const t of next.get(id) ?? []) if (!previous.has(t)) previous.set(t, id);
  }
  if (!previous.has(target)) return { start: target, choices };
  for (let id = target; id; id = previous.get(id)!) if (g.owners.has(id)) choices.set(g.parent(id), id);
  return { start, choices };
}
export function followRoute(g: GraphIndex, route: Route) {
  const next = destinations(g.chart);
  const seen = new Set<string>();
  const incoming = new Map<string, number>();
  for (const list of next.values()) for (const t of list) incoming.set(t, (incoming.get(t) ?? 0) + 1);
  const path: { node: Node; selected?: string; shared: boolean }[] = [];
  let id: string | undefined = route.start;
  while (id && g.all.has(id) && !seen.has(id)) {
    seen.add(id);
    const node: Node = g.all.get(id)!;
    const options = g.options(node);
    const selected: string | undefined =
      options.find((o) => o.id === route.choices.get(node.id))?.id ?? options[0]?.id;
    path.push({ node, selected, shared: (incoming.get(id) ?? 0) > 1 });
    id = next.get(selected ?? id)?.[0];
  }
  return { path, loop: id && seen.has(id) ? id : undefined };
}

export interface Entry {
  key: string;
  id: string;
  row?: string;
  place: string;
  title: string;
  text: string;
  content: string;
  group?: string;
  position?: string;
  order?: number;
}
export function entries(c: Flowchart) {
  const g = indexGraph(c),
    out = destinations(c),
    names = new Map(pages(c).map((p) => [p.id, p.name]));
  const result: Entry[] = [];
  const add = (e: Omit<Entry, 'content'>, data: unknown) => result.push({ ...e, content: JSON.stringify(data) });
  for (const [i, n] of g.cards.entries()) {
    const place = names.get(pageId(c, n)) + ' · ' + (n.text && n.rows ? n.text : '节点 ' + (i + 1));
    const parent = pageId(c, n);
    const { id, tag, text, automatic, actions, itemRef, gotoGraph } = n;
    add(
      {
        key: 'n:' + id,
        id,
        place,
        title: '节点',
        text: n.rows || !lines(n).length ? text : '',
        group: parent,
        position: JSON.stringify(n.position),
      },
      {
        tag: n.rows || lines(n).length ? 'passage' : tag,
        text: n.rows || !lines(n).length ? text : '',
        automatic,
        actions,
        itemRef,
        gotoGraph,
        to: n.optionOrder ? undefined : out.get(id),
      }
    );
    lines(n).forEach((r, j) =>
      add(
        {
          key: 'r:' + r.id,
          id,
          row: r.id,
          group: 'lines:' + id,
          order: j,
          place: place + ' · 第 ' + (j + 1) + ' 行',
          title: r.stageId || kinds[r.kind],
          text: [
            r.actor,
            r.text,
            r.cue,
            r.cueNote,
            r.left && 'actor' in r.left ? r.left.actor + ' ' + r.left.face : '',
            r.right && 'actor' in r.right ? r.right.actor + ' ' + r.right.face : '',
          ]
            .filter(Boolean)
            .join('　'),
        },
        r
      )
    );
    g.options(n).forEach((o, j) =>
      add(
        {
          key: 'o:' + o.id,
          id,
          row: o.id,
          group: 'options:' + id,
          order: j,
          place: place + ' · 选项 ' + (j + 1),
          title: '分支',
          text: o.text,
        },
        {
          text: o.text,
          once: o.once,
          when: o.when,
          actions: o.actions,
          explicitEnd: o.explicitEnd,
          to: out.get(o.id),
        }
      )
    );
  }
  const root = c.nodes.find((n) => n.tag === 'root')!.id;
  const meta = (key: string, title: string, text: string, data: unknown) =>
    add({ key, id: root, title, text, place: '剧本资料' }, data);
  meta('event', '剧本', c.plot.title, { title: c.plot.title, event: c.plot.event, mainKey: c.plot.mainKey });
  for (const p of c.plot.graphs ?? []) meta('graph:' + p.id, '对白图', p.name + ' ' + p.key, p);
  for (const v of c.plot.variables) meta('v:' + v.id, '变量', v.name + ' ' + (v.gameId ?? ''), v);
  for (const [kind, list] of Object.entries(c.plot.resources))
    for (const a of list) meta(kind + ':' + a.id, '资料', a.name + ' ' + (a.gameId ?? ''), a);
  return result;
}

// Longest increasing subsequence of surviving siblings. Insertions do not move every subsequent row.
function movedRows(before: Map<string, Entry>, after: Entry[]) {
  const groups = new Map<string, Entry[]>(),
    moved = new Set<string>();
  for (const e of after) {
    const old = before.get(e.key);
    if (!old) continue;
    if (old.group !== e.group || old.position !== e.position) moved.add(e.key);
    else if (e.group && old.order !== undefined) {
      const list = groups.get(e.group) ?? [];
      list.push(e);
      groups.set(e.group, list);
    }
  }
  for (const list of groups.values()) {
    const tails: number[] = [],
      prev: number[] = [];
    const rank = (i: number) => before.get(list[i].key)!.order!;
    list.forEach((e, i) => {
      let lo = 0,
        hi = tails.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (rank(tails[mid]) < rank(i)) lo = mid + 1;
        else hi = mid;
      }
      prev[i] = tails[lo - 1];
      tails[lo] = i;
      moved.add(e.key);
    });
    for (let i = tails[tails.length - 1]; i !== undefined; i = prev[i]) moved.delete(list[i].key);
    // For a single adjacent swap, anchor the dialogue and report the stage moving.
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1],
        b = list[i];
      if (
        rank(i - 1) === rank(i) + 1 &&
        moved.has(a.key) &&
        !moved.has(b.key) &&
        /^S\d+$/.test(b.title) &&
        !/^S\d+$/.test(a.title)
      ) {
        moved.delete(a.key);
        moved.add(b.key);
      }
    }
  }
  return moved;
}
export function compare(before: Flowchart, now: Flowchart) {
  const old = new Map(entries(before).map((e) => [e.key, e]));
  const current = entries(now),
    moved = movedRows(old, current);
  const changes: { kind: string; entry: Entry; previous?: Entry }[] = [];
  for (const entry of current) {
    const previous = old.get(entry.key);
    if (!previous) changes.push({ kind: '新增', entry });
    else {
      if (moved.has(entry.key)) changes.push({ kind: '移动', entry, previous });
      if (previous.content !== entry.content) changes.push({ kind: '改写', entry, previous });
      old.delete(entry.key);
    }
  }
  for (const entry of old.values()) changes.push({ kind: '删除', entry });
  return changes;
}
export function handoff(c: Flowchart) {
  const all = entries(c);
  const rows = new Map(c.nodes.flatMap((n) => lines(n).map((r) => [r.id, r] as const)));
  const notes: Entry[] = [];
  for (const e of all) {
    const r = e.row && rows.get(e.row);
    if (!r) continue;
    if (r.kind === 'dev' || r.kind === 'stage') notes.push(e);
    if (r.kind === 'dialogue' && (r.cue || r.cueNote)) notes.push({ ...e, title: 'cue · ' + (r.cue || '待填') });
    if ([r.left, r.right].some((p) => p && 'actor' in p && !p.actor)) notes.push({ ...e, title: '未绑定立绘' });
  }
  for (const v of c.plot.variables)
    if (v.binding && !v.gameId) notes.push({ ...all.find((e) => e.key === 'v:' + v.id)!, title: '未绑定变量' });
  for (const kind of ['actors', 'items'] as const)
    for (const a of c.plot.resources[kind])
      if (!a.gameId)
        notes.push({
          ...all.find((e) => e.key === kind + ':' + a.id)!,
          title: kind === 'actors' ? '角色无游戏键' : '未绑定物品',
        });
  return notes;
}

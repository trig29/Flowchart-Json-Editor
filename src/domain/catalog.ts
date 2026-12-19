import type { Flowchart, Portrait } from '../models/types';
export type Catalog = Pick<Flowchart['plot']['resources'], 'actors' | 'items'>;
export const kinds = ['actors', 'items'] as const;
export function mergeCatalog(current: Catalog, incoming: Catalog) {
  const merged = { actors: current.actors.slice(), items: current.items.slice() };
  const conflicts = [];
  for (const kind of kinds)
    for (const item of incoming[kind]) {
      const old = merged[kind].find((v) => v.id === item.id) || merged[kind].find((v) => v.name === item.name);
      if (!old) merged[kind].push(item);
      else if (item.name !== old.name || item.gameId !== old.gameId) conflicts.push({ kind, old, item });
    }
  return { merged, conflicts };
}
export function applyCatalog(c: Flowchart, data: Catalog): Flowchart {
  const actor = (name?: string, id?: string) =>
    id ? data.actors.find((a) => a.id === id) : data.actors.find((a) => a.name === name);
  const face = (p?: Portrait) => {
    if (!p || 'clear' in p || !p.ref) return p;
    const found = actor('', p.ref);
    return found ? { ...p, actor: found.gameId || '' } : p;
  };
  const variables = c.plot.variables.map((v) => {
    const item = data.items.find((i) => i.id === v.itemId);
    return item ? { ...v, gameId: item.gameId } : v;
  });
  return {
    ...c,
    plot: { ...c.plot, variables, resources: { ...c.plot.resources, ...data } },
    nodes: c.nodes.map((n) => ({
      ...n,
      rows: n.rows?.map((r) => {
        if (r.kind !== 'dialogue') return r;
        const a = actor(r.actor, r.actorRef ?? c.plot.resources.actors.find((v) => v.name === r.actor)?.id);
        return { ...r, actor: a?.name ?? r.actor, actorRef: a?.id, left: face(r.left), right: face(r.right) };
      }),
    })),
  };
}

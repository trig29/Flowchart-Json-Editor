import { useContext, useState } from 'react';
import { Tools } from './Card';
import { pageChart, pageId } from '../domain/logic';
import { arrange } from './layout';
import { indexGraph, uid } from './graph';
import type { Flowchart } from '../models/types';

type Group = Record<string, unknown> & { id: string; name: string; members: string[]; collapsed?: boolean };
export function groups(c: Flowchart) {
  return (c.plot.groups ?? []).filter(
    (g): g is Group =>
      typeof g.id === 'string' &&
      typeof g.name === 'string' &&
      Array.isArray(g.members) &&
      g.members.every((id) => typeof id === 'string')
  );
}
export function changeGroup(c: Flowchart, id: string, fields?: Partial<Group>) {
  return {
    ...c,
    plot: {
      ...c.plot,
      groups: c.plot.groups?.flatMap((g) => (g.id === id ? (fields ? [{ ...g, ...fields }] : []) : [g])),
    },
  };
}
export function localArrange(c: Flowchart, ids: string[]) {
  const first = c.nodes.find((n) => ids.includes(n.id))!;
  const g = indexGraph(arrange(pageChart(c, pageId(c, first))));
  const anchor = g.all.get(first.id)!;
  return {
    ...c,
    nodes: c.nodes.map((n) => {
      if (!ids.includes(n.id)) return n;
      const pos = g.all.get(n.id)!.position;
      return {
        ...n,
        position: {
          x: first.position.x + pos.x - anchor.position.x,
          y: first.position.y + pos.y - anchor.position.y,
        },
      };
    }),
  };
}
export function GroupActions() {
  const { graph, selection, edit } = useContext(Tools);
  const [name, setName] = useState('');
  const ids = selection.ids;
  return (
    <>
      <button onClick={() => edit((c) => localArrange(c, ids))}>局部整理</button>
      <label>
        分组名称
        <input value={name} placeholder="如 天台支线" onChange={(e) => setName(e.target.value)} />
      </label>
      <button
        disabled={groups(graph.chart).some((g) => g.members.some((id) => ids.includes(id)))}
        onClick={() =>
          edit((c) => ({
            ...c,
            plot: {
              ...c.plot,
              groups: [
                ...(c.plot.groups ?? []),
                { id: uid(), name: name.trim() || '分组 ' + (groups(c).length + 1), members: ids },
              ],
            },
          }))
        }
      >
        创建分组
      </button>
    </>
  );
}
export function GroupList({ page }: { page: string }) {
  const { graph, edit, select, locate } = useContext(Tools);
  return (
    <>
      {groups(graph.chart).map((g) => {
        const ids = g.members.filter((id) => {
          const n = graph.all.get(id);
          return n && pageId(graph.chart, n) === page;
        });
        return ids.length ? (
          <div className="group-line" key={g.id}>
            <button
              onClick={() => {
                locate(ids[0]);
                select({ ids });
              }}
            >
              {g.name} · {ids.length}
            </button>
            <button
              title={g.collapsed ? '展开分组' : '折叠分组'}
              onClick={() => {
                select({ ids: [] });
                edit((c) => changeGroup(c, g.id, { collapsed: !g.collapsed }));
              }}
            >
              {g.collapsed ? '＋' : '−'}
            </button>
            <button title="解除分组" onClick={() => edit((c) => changeGroup(c, g.id))}>
              ×
            </button>
          </div>
        ) : null;
      })}
    </>
  );
}

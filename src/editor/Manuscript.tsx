import { useContext, useMemo, useState } from 'react';
import { SourceDialog } from '../components/SourceDialog';
import { readV2 } from '../domain/document';
import { compare, entries, followRoute, type Route, type Entry } from '../domain/manuscript';
import { pageId, pages } from '../domain/logic';
import { ScriptLines, Tools } from './Card';
import { caption, lines, label } from './graph';
import type { Flowchart } from '../models/types';

export function Manuscript({ route, change }: { route: Route; change: (r: Route) => void }) {
  const { graph: g, select, locate } = useContext(Tools);
  const { path, loop } = followRoute(g, route);
  const names = new Map(pages(g.chart).map((p) => [p.id, p.name]));
  return (
    <div className="manuscript">
      <main>
        <h1>{g.chart.plot.title}</h1>
        <p>当前路径 · {path.length} 个节点　选择支线可切换下文，汇合段的修改对所有路径生效。</p>
        {path.map(({ node: n, selected, shared }, i) => (
          <section key={n.id} data-node={n.id}>
            <header>
              <button onClick={() => select({ ids: [n.id] })}>
                {String(i + 1).padStart(2, '0')}　{caption(n)}
              </button>
              {shared && <b>共享段</b>}
              <small>
                {names.get(pageId(g.chart, n))} {n.automatic ? ' · 自动演出' : ''}
              </small>
            </header>
            {lines(n).length > 0 && <ScriptLines node={n} script />}
            {selected && (
              <div className="branches">
                {g.options(n).map((o) => (
                  <button
                    key={o.id}
                    data-row={o.id}
                    aria-pressed={o.id === selected}
                    onClick={() => {
                      change({ ...route, choices: new Map(route.choices).set(n.id, o.id) });
                      select({ ids: [n.id], row: o.id });
                    }}
                  >
                    {o.text || '空选项'}
                  </button>
                ))}
              </div>
            )}
          </section>
        ))}
        {loop && (
          <button className="chosen" onClick={() => locate(loop)}>
            回环 · 跳到 {label(g.all.get(loop)!)}
          </button>
        )}
        {!path.length && <p>从大纲中选择一个节点查看路径。</p>}
      </main>
    </div>
  );
}

export async function readOther() {
  const result = await window.electronAPI.loadFile();
  if (!result.success) return;
  return readV2(JSON.parse(result.data!.replace(/^\uFEFF/, '')));
}
export function EntryLink({
  entry: e,
  disabled,
  go,
  detail,
}: {
  entry: Entry;
  disabled?: boolean;
  go: () => void;
  detail?: string;
}) {
  return (
    <button className="entry-link" disabled={disabled} onClick={go}>
      <b>{e.title}</b>
      <span>
        <small>{e.place}</small>
        {e.text || '（无正文）'}
        {detail && <small>{detail}</small>}
      </span>
    </button>
  );
}
export function Lookup({ diff, close }: { diff: boolean; close: () => void }) {
  const { graph, locate } = useContext(Tools);
  const [query, search] = useState(''),
    [before, load] = useState<Flowchart>(),
    [error, report] = useState('');
  const all = useMemo(() => entries(graph.chart), [graph]);
  const changes = useMemo(() => (before ? compare(before, graph.chart) : []), [before, graph]);
  const go = (e: Entry) => {
    close();
    requestAnimationFrame(() => locate(e.id, e.row));
  };
  const needle = query.trim().toLowerCase();
  const results = all.filter((e) => [e.title, e.place, e.text].join(' ').toLowerCase().includes(needle));
  return (
    <SourceDialog title={diff ? '版本对比' : '全文搜索'} close={close}>
      {diff ? (
        <>
          <p>以当前稿件为新版，选择之前保存的 .plot.json 或备份。不会更改工作文件。</p>
          <button
            className="primary"
            onClick={async () => {
              try {
                const other = await readOther();
                if (other) {
                  load(other);
                  report('');
                }
              } catch (e) {
                report(String(e));
              }
            }}
          >
            选择旧版源文件
          </button>
          {error && <p>{error}</p>}
          {before && (
            <>
              <p>
                {before.plot.documentId !== graph.chart.plot.documentId
                  ? '文档 ID 不同，仅按相同节点和行 ID 匹配。'
                  : ''}
                {before.plot.title} → {graph.chart.plot.title}　共 {changes.length} 处变化
              </p>
              <div className="entry-list">
                {changes.map(({ entry: e, previous: p, kind }, i) => (
                  <EntryLink
                    key={i}
                    entry={{ ...e, title: kind + ' · ' + e.title }}
                    disabled={kind === '删除'}
                    go={() => go(e)}
                    detail={
                      p
                        ? kind === '移动'
                          ? '原位置 · ' + p.place
                          : '原文 · ' + (p.text !== e.text ? p.text : '属性或连线变化')
                        : undefined
                    }
                  />
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <input
            autoFocus
            type="search"
            placeholder="搜索全剧本、角色、选项、演出编号或 cue"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <p>{results.length} 条结果 · 所有对白图</p>
          <div className="entry-list">
            {results.map((e) => (
              <EntryLink key={e.key} entry={e} go={() => go(e)} />
            ))}
          </div>
        </>
      )}
    </SourceDialog>
  );
}

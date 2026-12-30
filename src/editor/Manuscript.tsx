import { useContext, useMemo, useState } from 'react';
import { SourceDialog } from '../components/SourceDialog';
import { readV2 } from '../domain/document';
import { compare, entries, followRoute, routeTo, type Route, type Entry } from '../domain/manuscript';
import { pageId, pages } from '../domain/logic';
import { ScriptLines, Tools } from './Card';
import { useRowDrag } from './RowTools';
import { ComposedText } from './ComposedText';
import { addOption, blockLinks, deleteBlock, caption, insert, lines, label, link, patch, line, names as kinds } from './graph';
import { below } from './layout';
import { GitFork, Plus, Check, ArrowRight, SlidersHorizontal, Trash2, GripVertical } from 'lucide-react';
import type { Flowchart, Node } from '../models/types';

type RouteProps = { route: Route; change: (r: Route) => void };

function Choices({ node, route, change, selected }: RouteProps & { node: Node; selected: string }) {
  const { graph: g, edit, type, focus, begin, finish, select, add, properties, canvas } = useContext(Tools);
  const options = g.options(node);
  const normal = node.tag === 'choiceFlag' || node.tag === 'passage' || node.tag === 'root';
  function choose(id: string) {
    change({ ...route, choices: new Map(route.choices).set(node.id, id) });
    select({ ids: [node.id], row: id });
  }
  function append() {
    const item = addOption(g.chart, node);
    edit(() => item.chart);
    choose(item.id);
    focus(node.id, item.id);
  }
  const drag = useRowDrag((from,to)=>{
    const order = [...node.optionOrder!];
    const [id] = order.splice(from,1);
    order.splice(to,0,id);
    edit(c=>patch(c,node.id,{optionOrder:order}));
  });
  if (!normal) return <div className="logic-summary">
    <button onClick={() => canvas(node.id)}>在流程图编辑{kinds[node.tag as keyof typeof kinds]}</button>
    <div className="branches">{options.map(o =>
      <button key={o.id} data-row={o.id} aria-pressed={selected === o.id} onClick={() => choose(o.id)}>{o.text || '其他'}</button>
    )}</div>
  </div>;
  const targets = g.cards.filter(t => t.tag !== 'root' && t.tag !== 'option' && pageId(g.chart,t) === pageId(g.chart,node));
  return <div className="choice-editor">
    {options.map((o,i) => {
      const outgoing = g.edges.filter(e => e.sourceNodeId === o.id);
      const target = outgoing[0]?.targetNodeId;
      const complex = outgoing.length > 1 || o.gotoGraph || g.owners.get(o.id) !== node.id;
      return <div className={'story-option' + (selected === o.id ? ' reading' : '')} data-row={o.id} key={o.id} {...drag.row(i)}>
        <div className="option-line">
          <span className="grip" {...drag.handle(i,(i+1)+' · '+o.text,options.length>1)}><GripVertical/></span>
          <button className="path-index"  aria-pressed={selected === o.id} title="切换到这条路径" onClick={() => choose(o.id)}>{i+1}</button>
          <ComposedText rows={1} value={o.text}
            measure={el=>{if(el && el.offsetWidth){el.style.height='0';el.style.height=el.scrollHeight+'px';}}} aria-label={'选项 ' + (i+1)} placeholder="写下选项内容"
            onFocus={() => { select({ids:[node.id],row:o.id}); begin(); }} onBlur={finish}
            onText={text => type(c => patch(c, o.id, {text}))}
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.shiftKey) return;
              e.preventDefault();
              if (options[i+1]) focus(node.id, options[i+1].id);
              else append();
            }}/>
          {selected===o.id ? <span className="current-route"><Check/>当前分支</span>
            : <button className="switch-route" onClick={()=>choose(o.id)}>切换到此分支<ArrowRight/></button>}
          <button title="条件与动作"  onClick={() => properties(node.id, o.id)}><SlidersHorizontal/>{o.when || o.once || o.actions?.length ? '有条件或动作' : ''}</button>
        </div>
        <div className="destinations">
          {complex ? <button onClick={() => canvas(node.id)}>在流程图中编辑</button> : <>
            <span>后续</span>
            <select aria-label={'选项 ' + (i+1) + ' 的去向'} value={target ?? ''}
              onChange={e => { const next=e.target.value; choose(o.id); edit(c => link(c, o.id, next || undefined)); }}>
              <option value="">无后续 · 自动结束</option>
              {targets.map(t => <option value={t.id} key={t.id}>{label(t)}{t.id===node.id?'（回到选择）':''}</option>)}
            </select>
            {!target && <button onClick={() => { choose(o.id); add('passage', o.id); }}><Plus/>接着写</button>}
          </>}
        </div>
      </div>;
    })}
    <button className="append-choice" onClick={append}><Plus/>添加选项</button>
  </div>;
}

function DeleteBlock({ node, cancel, done }: {node:Node;cancel:()=>void;done:()=>void}) {
  const { graph:g, edit } = useContext(Tools);
  const { incoming, safe, referenced } = blockLinks(g.chart,node);
  const [keep,setKeep] = useState(node.optionOrder?.length ? '' : safe[0]?.id || '');
  return <SourceDialog title={'删除整个'+caption(node)+'？'} close={cancel}>
    {referenced ? <p>其他节点还在判断本块的选项是否已选。请先移除对应条件。</p> : <>
      <p>将删除「{label(node)}」{node.optionOrder?.length ? '及其 '+node.optionOrder.length+' 个选项' : '中的全部内容'}。后续段落会保留，删除后可以撤销。</p>
      {!!incoming.length && !!safe.length && <label className="keep-target">删除后，原来的 {incoming.length} 条入线
        <select value={keep} onChange={e=>setKeep(e.target.value)}>
          <option value="">断开连接，后文留在大纲里</option>
          {safe.map(t => <option key={t.id} value={t.id}>接到「{label(t)}」</option>)}
        </select>
      </label>}
      {incoming.length>1 && <p>这段内容由多条路径共用，删除会影响所有路径。</p>}
    </>}
    <footer><button onClick={cancel}>取消</button>
      {!referenced && <button className="delete-block" onClick={()=>{
        edit(c=>deleteBlock(c,node,keep || undefined));done();
      }}>删除整块</button>}
    </footer>
  </SourceDialog>;
}

export function Manuscript({ route, change }: RouteProps) {
  const { graph: g, select, locate, canvas, begin, finish, type, add } = useContext(Tools);
  const [deleting,setDeleting] = useState<Node>();
  const { path, loop } = followRoute(g, route);
  const names = new Map(pages(g.chart).map((p) => [p.id, p.name]));
  const root = path[0]?.node;
  const blank = root?.tag === 'root' && path.length === 1 && !root.optionOrder?.length &&
    !g.chart.nodes.some(n => n.id !== root.id && pageId(g.chart,n) === pageId(g.chart,root));
  // An empty sheet has a stable, virtual first row. Materialize it only on an actual edit.
  const initial = useMemo(() => blank ? insert(g.chart, 'passage', below(root, g), root.id, undefined, [line()]) : undefined,
    [blank, root?.id]);
  const visible = path.filter(p => p.node.tag !== 'root' || p.selected);
  if (initial) visible.push({node: initial.chart.nodes.find(n => n.id === initial.id)!, shared:false});
  return (
    <div className="manuscript">
      {deleting && <DeleteBlock node={deleting} cancel={()=>setDeleting(undefined)} done={()=>{
        setDeleting(undefined);
        select({ids:[]});
        if (route.start===deleting.id) change(routeTo(g));
      }}/>}
      <main>
        <div className="paper-kicker">{root?.tag !== 'root' ? '独立草稿' : names.get(pageId(g.chart, root))}
          {path.some(p => p.selected) && '　/　当前阅读路径'}</div>
        <h1><input aria-label="剧本标题" placeholder="未命名剧本" value={g.chart.plot.title}
          onFocus={begin} onBlur={finish} onChange={e => type(c => ({...c, plot:{...c.plot,title:e.target.value}}))}/></h1>
        {visible.map(({ node: n, selected, shared }, i) => (
          <section key={n.id} data-node={n.id} className={selected ? 'choice-block' : 'passage-block'}>
            <header>
              <button onClick={() => select({ ids: [n.id] })}>
                {String(i + 1).padStart(2, '0')}　{caption(n)}
              </button>
              {shared && <b title="修改会影响所有经过这里的路径">共享段 · 多条路径共用</b>}
              {selected && <GitFork/>}
              {names.size > 1 && <small>{names.get(pageId(g.chart,n))}</small>}
              {n.tag!=='root' && !initial && <button className="block-trash" title="删除整块" aria-label={'删除整块 · '+label(n)}
                onClick={()=>setDeleting(n)}><Trash2/></button>}
            </header>
            {lines(n).length > 0 && <ScriptLines node={n} script initial={initial?.chart} />}
            {selected && <Choices node={n} route={route} change={change} selected={selected}/>}
            {!selected && !lines(n).length && n.tag !== 'end' &&
              <button className="logic-summary" onClick={() => canvas(n.id)}>在流程图中编辑 · {label(n)}</button>}
          </section>
        ))}
        {loop && g.all.has(loop) && <button className="chosen" onClick={() => locate(loop)}>回环 · 返回{label(g.all.get(loop)!)}</button>}
        {!visible.length && <p>当前路径没有可阅读的段落。请从大纲选择草稿，或在流程图中连接入口。</p>}
        {root?.tag==='root' && !visible.length && !root.optionOrder?.length &&
          <button className="chosen" onClick={()=>add('passage',root.id)}>从入口添加对白</button>}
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

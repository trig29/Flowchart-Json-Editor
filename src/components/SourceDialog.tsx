import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Flowchart } from '../models/types';
import type { Migration } from '../domain/open';
import { promoteStages } from '../domain/document';

export function SourceDialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="source-dialog" onCancel={close} onKeyDown={event => event.stopPropagation()}>
    <header><h2>{title}</h2><button onClick={close}>关闭</button></header>
    {children}
  </dialog>;
}

export function MigrationDialog({ migration, close, accept }: {
  migration: Migration; close: () => void; accept: (chart: Flowchart) => void;
}) {
  const [chart, update] = useState(migration.chart);
  const [stages, setStages] = useState(new Set<string>());
  const nodes = new Map(chart.nodes.map(n => [n.id, n]));
  function move(key: string, index: number, step: number) {
    const order = [...nodes.get(key)!.optionOrder!];
    const target = index + step;
    [order[index], order[target]] = [order[target], order[index]];
    update({ ...chart, nodes: chart.nodes.map(n => n.id === key ? { ...n, optionOrder: order } : n) });
  }
  return <SourceDialog title="迁移旧版流程图" close={close}>
    <p>{chart.plot.title} · {chart.nodes.length} 个节点 · {chart.edges.length} 条连线</p>
    <p>原件保持不变。已按旧坐标推断一次选项顺序，调整顺序不会改变连线和编号。</p>
    {chart.nodes.filter(n => n.optionOrder).map(n => <section key={n.id}>
      <h3>{n.text || '选择'} · {n.id}</h3>
      {n.optionOrder!.map((key, i, order) => <div className="plot-row" key={key}>
        <span>{i + 1}. {nodes.get(key)!.text || '空选项'}</span>
        <button disabled={!i} onClick={() => move(n.id,i,-1)}>上移</button>
        <button disabled={i === order.length - 1} onClick={() => move(n.id,i,1)}>下移</button>
      </div>)}
    </section>)}
    {!!migration.suggestions.length && <section>
      <h3>建议转为演出 · 未勾选的内容保留为备注</h3>
      {migration.suggestions.map(key => <label key={key}>
        <input type="checkbox" checked={stages.has(key)} onChange={event => {
          const next = new Set(stages);
          if (event.target.checked) next.add(key); else next.delete(key);
          setStages(next);
        }} /> {nodes.get(key)!.text}
      </label>)}
    </section>}
    {!!migration.report.length && <section><h3>需复核 · {migration.report.length}</h3>
      {migration.report.map((text,i) => <p key={i}>{text}</p>)}</section>}
    <footer><button onClick={close}>取消</button>
      <button className="vsBtnPrimary" onClick={() => accept(promoteStages(chart, stages))}>确认迁移</button>
    </footer>
  </SourceDialog>;
}

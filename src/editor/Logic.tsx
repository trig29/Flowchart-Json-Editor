import { useContext, useState } from 'react';
import { Plus, Trash2, SlidersHorizontal } from 'lucide-react';
import { SourceDialog } from '../components/SourceDialog';
import { roleNames, type Variable, type Value, type Term, type Action, pages, pageId } from '../domain/logic';
import type { Node } from '../models/types';
import { Tools } from './Card';
import { addGraph, patch, uid } from './graph';
import './logic.css';

function ValueField({ value, set }: { value: Value; set: (value: Value) => void }) {
  if (typeof value === 'boolean')
    return (
      <select aria-label="值" value={String(value)} onChange={(e) => set(e.target.value === 'true')}>
        <option value="true">是</option>
        <option value="false">否</option>
      </select>
    );
  return (
    <input
      aria-label="值"
      type="number"
      step="1"
      value={value}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isSafeInteger(n)) set(n);
      }}
    />
  );
}

export function Settings({ close, go }: { close: () => void; go: (id: string) => void }) {
  const { graph, edit } = useContext(Tools);
  const c = graph.chart;
  const [vars, setVars] = useState(c.plot.variables);
  const [list, update] = useState(pages(c).map((p, i) => (i ? p : { ...p, key: c.plot.mainKey ?? '' })));
  const [kind, choose] = useState('count');
  const [name, write] = useState('');
  const [error, alert] = useState('');
  const change = (id: string, fields: Partial<Variable>) =>
    setVars(vars.map((v) => (v.id === id ? { ...v, ...fields } : v)));
  function save() {
    if (vars.some((v) => !v.name.trim()) || new Set(vars.map((v) => v.name.trim())).size !== vars.length) {
      alert('请使用不同的非空变量名');
      return;
    }
    if (list.some((p) => !p.name.trim())) {
      alert('请填写对白图名称');
      return;
    }
    let next = c;
    let last = '';
    for (const p of list.slice(1)) {
      if (c.plot.graphs?.some((a) => a.id === p.id)) continue;
      const added = addGraph(next, p.name, p.key, p.id);
      next = added.chart;
      last = added.id;
    }
    const kept = new Set(list.map((p) => p.id));
    next = {
      ...next,
      nodes: next.nodes.filter((n) => kept.has(pageId(next, n))),
      plot: {
        ...next.plot,
        mainKey: list[0].key || undefined,
        graphs: list.length > 1 ? list.slice(1) : undefined,
        variables: vars,
      },
    };
    edit(() => next);
    close();
    if (last) go(last);
  }
  return (
    <SourceDialog title="变量与对白图" close={close}>
      <div className="logic-settings">
        <h3>事件变量</h3>
        <p>局部状态在事件开始时重置。外部条件可先用模拟值预演，导出前再填游戏 ID。</p>
        <div className="new-var">
          <input
            aria-label="新变量名"
            placeholder="名称，如交谈次数"
            value={name}
            onChange={(e) => write(e.target.value)}
          />
          <select aria-label="变量类型" value={kind} onChange={(e) => choose(e.target.value)}>
            <option value="count">整数计数</option>
            <option value="bool">布尔开关</option>
            {Object.entries(roleNames).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <button
            className="primary"
            disabled={!name.trim()}
            onClick={() => {
              setVars([
                ...vars,
                {
                  id: uid(),
                  name: name.trim(),
                  initial: kind === 'count' || kind === 'progress' ? 0 : false,
                  binding: kind in roleNames ? (kind as Variable['binding']) : undefined,
                },
              ]);
              write('');
            }}
          >
            <Plus />
            添加变量
          </button>
        </div>
        {vars.map((v) => {
          const used = c.nodes.some(
            (n) =>
              n.itemRef === v.id ||
              n.actions?.some((a) => a.ref === v.id) ||
              n.when?.terms.some((t) => !t.chosen && t.ref === v.id)
          );
          return (
            <div key={v.id} className="variable">
              <input aria-label="变量名" value={v.name} onChange={(e) => change(v.id, { name: e.target.value })} />
              <small>
                {v.binding ? roleNames[v.binding] : typeof v.initial === 'boolean' ? '布尔开关' : '整数计数'}
              </small>
              <label>
                {v.binding ? '模拟值' : '初值'}
                <ValueField value={v.initial} set={(initial) => change(v.id, { initial })} />
              </label>
              {v.binding === 'progress' && (
                <input
                  placeholder="地图 ID"
                  value={v.map ?? ''}
                  onChange={(e) => change(v.id, { map: e.target.value })}
                />
              )}
              {v.binding === 'item' && c.plot.resources.items.length > 0 && (
                <select
                  aria-label="绑定物品资料"
                  value={v.itemId ?? ''}
                  onChange={(e) => {
                    const item = c.plot.resources.items.find((i) => i.id === e.target.value);
                    change(v.id, { itemId: item?.id, gameId: item?.gameId });
                  }}
                >
                  <option value="">手填物品 ID</option>
                  {c.plot.resources.items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
              )}
              {v.binding && (
                <input
                  disabled={!!v.itemId}
                  placeholder="游戏 ID"
                  value={v.gameId ?? ''}
                  onChange={(e) => change(v.id, { gameId: e.target.value })}
                />
              )}
              <button
                disabled={used}
                title={used ? '先移除引用再删除' : '删除变量'}
                onClick={() => setVars(vars.filter((t) => t !== v))}
              >
                <Trash2 />
              </button>
            </div>
          );
        })}
        <hr />
        <h3>对白图</h3>
        <p>每张图对应一个对白键。使用跳转节点切换到另一张图的入口，所有图共享本次事件的变量。只有空图可移除。</p>
        {list.map((p, i) => (
          <div className="page-edit" key={p.id}>
            <input
              aria-label="图名称"
              disabled={!i}
              value={p.name}
              onChange={(e) => update(list.map((t) => (t === p ? { ...p, name: e.target.value } : t)))}
            />
            <input
              aria-label="对白键"
              placeholder={i ? '对白键，如 roof_book' : '默认使用事件 ID'}
              value={p.key}
              onChange={(e) => update(list.map((t) => (t === p ? { ...p, key: e.target.value } : t)))}
            />
            {i > 0 && (
              <button
                title="移除空图"
                disabled={c.nodes.some((n) => (n.graphId === p.id && n.tag !== 'root') || n.gotoGraph === p.id)}
                onClick={() => update(list.filter((t) => t !== p))}
              >
                <Trash2 />
              </button>
            )}
          </div>
        ))}
        <button onClick={() => update([...list, { id: uid(), name: '对白图 ' + (list.length + 1), key: '' }])}>
          <Plus />
          添加对白图
        </button>
        {error && <p className="danger">{error}</p>}
      </div>
      <footer>
        <button onClick={close}>取消</button>
        <button className="primary" onClick={save}>
          应用设置
        </button>
      </footer>
    </SourceDialog>
  );
}

export function LogicFields({
  node: n,
  condition = false,
  fallback = false,
}: {
  node: Node;
  condition?: boolean;
  fallback?: boolean;
}) {
  const { graph, edit, settings } = useContext(Tools);
  const vars = graph.chart.plot.variables;
  const locals = vars.filter((v) => !v.binding);
  const opts = graph.chart.nodes.filter(
    (t) => t.tag === 'option' && !['condition', 'present'].includes(graph.all.get(graph.parent(t.id))?.tag ?? '')
  );
  const change = (fields: Partial<Node>) => edit((c) => patch(c, n.id, fields));
  const terms = n.when?.terms ?? [];
  const actions = n.actions ?? [];
  const update = (list: Term[]) =>
    change({ when: list.length ? { mode: n.when?.mode ?? 'all', terms: list } : undefined });
  const write = (list: Action[]) => change({ actions: list.length ? list : undefined });
  return (
    <div className="logic-fields">
      {n.tag === 'present' ? (
        <>
          <label>
            目标物品
            <select value={n.itemRef ?? ''} onChange={(e) => change({ itemRef: e.target.value })}>
              <option value="">选择物品</option>
              {vars
                .filter((v) => v.binding === 'item')
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
            </select>
          </label>
          <p>三个结果各连接一段非空对白，随后一起结束或汇合。出示不会消耗物品。</p>
        </>
      ) : (
        <>
          {!condition && n.tag === 'option' && (
            <label className="once">
              <input
                type="checkbox"
                checked={!!n.once}
                onChange={(e) => change({ once: e.target.checked || undefined })}
              />
              只选一次
            </label>
          )}
          {n.tag === 'option' && !fallback && (
            <>
              <h4>{condition ? '匹配条件' : '显示条件'}</h4>
              {terms.length > 1 && (
                <select
                  aria-label="条件组合"
                  value={n.when?.mode}
                  onChange={(e) => change({ when: { mode: e.target.value as 'all' | 'any', terms } })}
                >
                  <option value="all">全部满足</option>
                  <option value="any">任一满足</option>
                </select>
              )}
              {terms.map((t, i) => {
                const set = (fields: Partial<Term>) =>
                  update(terms.map((v, j) => (i === j ? { ...v, ...fields } : v)));
                return (
                  <div className="rule" key={i}>
                    <select
                      aria-label="条件来源"
                      value={(t.chosen ? 'c' : 'v') + t.ref}
                      onChange={(e) => {
                        const ref = e.target.value.slice(1),
                          chosen = e.target.value.startsWith('c');
                        set({
                          ref,
                          chosen,
                          op: '==',
                          value: chosen || typeof vars.find((v) => v.id === ref)?.initial === 'boolean' ? true : 0,
                        });
                      }}
                    >
                      <option value="v">请选择变量或选项</option>
                      {vars.map((v) => (
                        <option key={v.id} value={'v' + v.id}>
                          {v.name}
                        </option>
                      ))}
                      {opts.map((o) => (
                        <option key={o.id} value={'c' + o.id}>
                          已选 · {o.text}
                        </option>
                      ))}
                    </select>
                    <div>
                      <select
                        aria-label="比较"
                        value={t.op}
                        onChange={(e) => set({ op: e.target.value as Term['op'] })}
                      >
                        {(typeof t.value === 'number' ? ['==', '!=', '>=', '>', '<=', '<'] : ['==', '!=']).map(
                          (op) => (
                            <option key={op}>{op}</option>
                          )
                        )}
                      </select>
                      <ValueField value={t.value} set={(value) => set({ value })} />
                      <button title="移除条件" onClick={() => update(terms.filter((v) => v !== t))}>
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                );
              })}
              <button
                onClick={() =>
                  update([
                    ...terms,
                    { ref: vars[0]?.id ?? '', op: '==', value: typeof vars[0]?.initial === 'boolean' ? true : 0 },
                  ])
                }
              >
                <Plus />
                添加条件
              </button>
            </>
          )}
          {actions.map((a, i) => {
            const v = locals.find((v) => v.id === a.ref);
            const set = (fields: Partial<Action>) =>
              write(actions.map((x, j) => (i === j ? { ...x, ...fields } : x)));
            return (
              <div className="rule" key={i}>
                <select
                  aria-label="修改变量"
                  value={a.ref}
                  onChange={(e) =>
                    set({
                      ref: e.target.value,
                      op: 'set',
                      value: locals.find((v) => v.id === e.target.value)!.initial,
                    })
                  }
                >
                  {locals.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <div>
                  <select
                    aria-label="修改方式"
                    value={a.op}
                    onChange={(e) => set({ op: e.target.value as Action['op'] })}
                  >
                    <option value="set">设为</option>
                    {typeof v?.initial === 'boolean' ? (
                      <option value="toggle">取反</option>
                    ) : (
                      <option value="add">加上</option>
                    )}
                  </select>
                  {a.op !== 'toggle' && <ValueField value={a.value} set={(value) => set({ value })} />}
                  <button title="移除动作" onClick={() => write(actions.filter((x) => x !== a))}>
                    <Trash2 />
                  </button>
                </div>
              </div>
            );
          })}
          <button
            disabled={!locals.length}
            title={locals.length ? '按顺序执行' : '请先创建局部变量'}
            onClick={() =>
              write([
                ...actions,
                {
                  ref: locals[0].id,
                  op: typeof locals[0].initial === 'boolean' ? 'set' : 'add',
                  value: typeof locals[0].initial === 'boolean' ? true : 1,
                },
              ])
            }
          >
            <Plus />
            {n.tag === 'action' ? '添加动作' : condition ? '命中后动作' : '选择后动作'}
          </button>
        </>
      )}
      <button onClick={settings}>
        <SlidersHorizontal />
        管理变量
      </button>
    </div>
  );
}

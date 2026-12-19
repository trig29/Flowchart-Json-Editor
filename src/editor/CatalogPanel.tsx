import { useContext, useState } from 'react';
import { SourceDialog } from '../components/SourceDialog';
import { kinds, applyCatalog, mergeCatalog, type Catalog } from '../domain/catalog';
import { Tools } from './Card';
import { readOther } from './Manuscript';
import { Trash2 } from 'lucide-react';

const titles = { actors: '角色', items: '物品' };
export function CatalogPanel({ close, project }: { close: () => void; project: string | null }) {
  const { graph, edit } = useContext(Tools);
  const c = graph.chart;
  const { actors, items } = c.plot.resources;
  const [data, update] = useState<Catalog>({ actors, items });
  const [conflicts, show] = useState<ReturnType<typeof mergeCatalog>['conflicts']>([]);
  const [message, report] = useState('');
  const key = 'plot-catalog/' + (project || 'default');
  const valid = () =>
    kinds.every(
      (kind) =>
        data[kind].every((a) => a.name.trim()) &&
        new Set(data[kind].map((a) => a.name.trim())).size === data[kind].length
    );
  function merge(incoming: Catalog) {
    const { merged, conflicts } = mergeCatalog(data, incoming);
    update(merged);
    show(conflicts);
    report('已加入新资料。冲突默认保留本稿内容。');
  }
  function save() {
    if (!valid()) {
      report('请检查空白或重复的资料名');
      return;
    }
    edit((chart) => applyCatalog(chart, data));
    close();
  }
  return (
    <SourceDialog title="角色与物品资料" close={close}>
      <p>资料随剧本交付。角色游戏键用于立绘，物品可在「变量与对白图」绑定。当前资料库 · {project || '本机默认'}</p>
      <div className="catalog-tools" aria-label="资料合入与备份">
        <button
          onClick={async () => {
            try {
              const other = await readOther();
              if (other) merge(other.plot.resources);
            } catch (e) {
              report(String(e));
            }
          }}
        >
          从其他剧本合入
        </button>
        <button
          onClick={() => {
            try {
              if (!valid()) throw Error('请先检查资料名称');
              const old = localStorage.getItem(key);
              if (old) localStorage.setItem(key + '/previous', old);
              localStorage.setItem(key, JSON.stringify(data));
              report('已保存本机资料库');
            } catch (e) {
              report(String(e));
            }
          }}
        >
          保存到资料库
        </button>
        {['', '/previous'].map((s) => (
          <button
            key={s}
            disabled={!localStorage.getItem(key + s)}
            onClick={() => {
              try {
                merge(JSON.parse(localStorage.getItem(key + s)!));
              } catch (e) {
                report(String(e));
              }
            }}
          >
            {s ? '从上版合入' : '从资料库合入'}
          </button>
        ))}
      </div>
      {message && <p>{message}</p>}
      {conflicts.map(({ kind, old, item }, i) => (
        <div key={i} className="catalog-row">
          <span>
            本稿 · {old.name} / {old.gameId || '未绑定'}
          </span>
          <span>
            外部 · {item.name} / {item.gameId || '未绑定'}
          </span>
          <button
            onClick={() => {
              update({ ...data, [kind]: data[kind].map((a) => (a.id === old.id ? { ...item, id: a.id } : a)) });
              show(conflicts.filter((x) => x.old.id !== old.id));
            }}
          >
            使用外部值
          </button>
        </div>
      ))}
      {kinds.map((kind) => (
        <section key={kind}>
          <h3>
            {titles[kind]} · {data[kind].length}
          </h3>
          {data[kind].map((a) => {
            const used =
              c.nodes.some((n) =>
                n.rows?.some(
                  (r) => r.actorRef === a.id || [r.left, r.right].some((p) => p && 'ref' in p && p.ref === a.id)
                )
              ) || c.plot.variables.some((v) => v.itemId === a.id);
            return (
              <div className="catalog-row" key={a.id}>
                {(['name', 'gameId'] as const).map((field) => (
                  <input
                    key={field}
                    placeholder={field === 'name' ? titles[kind] + '名称' : '游戏键（可后填）'}
                    value={a[field] ?? ''}
                    onChange={(e) =>
                      update({
                        ...data,
                        [kind]: data[kind].map((t) => (t === a ? { ...a, [field]: e.target.value } : t)),
                      })
                    }
                  />
                ))}
                <button
                  title={used ? '请先移除引用' : '删除资料'}
                  disabled={used}
                  onClick={() => update({ ...data, [kind]: data[kind].filter((t) => t !== a) })}
                >
                  <Trash2 />
                </button>
              </div>
            );
          })}
          <button
            onClick={() => update({ ...data, [kind]: [...data[kind], { id: crypto.randomUUID(), name: '' }] })}
          >
            添加{titles[kind]}
          </button>
        </section>
      ))}
      <footer>
        <button onClick={close}>取消</button>
        <button className="primary" onClick={save}>
          应用到剧本
        </button>
      </footer>
    </SourceDialog>
  );
}

import { handoff } from '../domain/manuscript';
import { EntryLink } from './Manuscript';
import { useContext, useState } from 'react';
import { Archive, ArrowUpRight, CheckCircle2, Download, FileCode2, FileJson, Play } from 'lucide-react';
import { SourceDialog } from '../components/SourceDialog';
import type { Compilation, Source } from '../compiler';
import type { Generated } from '../exporters/godot';
import { Tools } from './Card';
import { label, lines } from './graph';
import './delivery.css';

export type Review = {
  result: Compilation;
  files?: Generated;
  source: string;
  mode: 'game' | 'bundle' | 'check';
};

export function Delivery({ review, close, play }: { review: Review; close: () => void; play: () => void }) {
  const { graph, locate, properties, settings } = useContext(Tools);
  const { files, result, source } = review;
  const [bundle, choose] = useState(review.mode === 'bundle');
  const [tab, setTab] = useState<'gd' | 'json'>('json');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const [failure, setFailure] = useState('');
  const notes = handoff(graph.chart);
  const output = files?.[tab];
  const { event, map } = result.program ?? {};
  const privateNotes = graph.cards.some((n) => lines(n).some((r) => r.kind === 'comment'));
  function jump(target: Source, names?: 'event' | 'graph') {
    if (busy) return;
    close();
    if (names) {
      if (names === 'graph') settings();
      else properties();
      return;
    }
    requestAnimationFrame(() => locate(target.id, target.row));
  }
  async function save() {
    if (!files || !event || !map || busy) return;
    if (bundle && privateNotes && !confirm('交付包中的可编辑源稿含备注，接收者可以看到。继续导出？')) return;
    setBusy(true);
    setSaved('');
    setFailure('');
    try {
      if (!window.electronAPI?.deliverEvent) throw Error('请在桌面版中导出文件。');
      const r = await window.electronAPI.deliverEvent({
        map,
        event,
        json: files.json.content,
        script: files.gd.content,
        source: bundle ? source : undefined,
      });
      if (r.success && r.path) setSaved(r.path);
    } catch (err) {
      setFailure(String(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <SourceDialog
      title={files ? '导出预览' : review.mode === 'check' ? '预演前检查' : '导出前检查'}
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="delivery">
        {notes.length > 0 && (
          <details className="handoff">
            <summary>演出与待绑定资料 · {notes.length}</summary>
            <div className="entry-list">
              {notes.map((note, i) => (
                <EntryLink key={i} entry={note} go={() => jump(note)} />
              ))}
            </div>
          </details>
        )}
        {result.issues.length > 0 && (
          <div className="export-issues">
            {result.issues.map((issue, i) => (
              <div className="check-item" key={i}>
              <button className="issue" onClick={() => jump(issue, issue.field)}>
                <em data-level={issue.level}>{issue.level}</em>
                <span>
                  {issue.message}
                  <small>{graph.all.has(issue.id) ? label(graph.all.get(issue.id)!) : ''}</small>
                </span>
                <ArrowUpRight />
              </button>
              </div>
            ))}
          </div>
        )}
        {!files ? (
          <p>点击问题返回编辑。草稿仍可保存和导出可编辑副本。</p>
        ) : (
          <>
            <div className="export-tabs">
              <button className={tab === 'json' ? 'chosen' : ''} onClick={() => setTab('json')}>
                <FileJson />
                {files.json.name}
              </button>
              <button className={tab === 'gd' ? 'chosen' : ''} onClick={() => setTab('gd')}>
                <FileCode2 />
                {files.gd.name}
              </button>
              <small>点击带标记的行可返回原文</small>
            </div>
            {output && (
              <div className="code-view" key={tab}>
                {output.content
                  .trimEnd()
                  .split('\n')
                  .map((text, i) => {
                    const target = output.locations[i];
                    return (
                      <div key={i} className={target ? 'linked' : ''} onClick={() => target && jump(target)}>
                        <button
                          tabIndex={target ? 0 : -1}
                          disabled={!target}
                          title={target ? '定位源节点' : undefined}
                        >
                          {i + 1}
                        </button>
                        <code>{text || ' '}</code>
                      </div>
                    );
                  })}
              </div>
            )}
            <div className="export-method">
              <label>
                <input
                  type="radio"
                  checked={!bundle}
                  disabled={busy}
                  onChange={() => {
                    choose(false);
                    setSaved('');
                  }}
                />{' '}
                游戏文件
              </label>
              <label>
                <input
                  type="radio"
                  checked={bundle}
                  disabled={busy}
                  onChange={() => {
                    choose(true);
                    setSaved('');
                  }}
                />{' '}
                完整交付包 ZIP
              </label>
            </div>
            <p>
              {bundle
                ? 'ZIP 内含 source/ 可编辑流程图和 game/ 游戏文件。'
                : '将新建 ' + event + ' 目录，重名自动编号。'}
              本事件的对白键为 <b>{result.program?.keys.join('、')}</b>，请将这些键合入同名地图文件{' '}
              <b>{files.json.name}</b>。
            </p>
          </>
        )}
        {saved && (
          <div className="success">
            <CheckCircle2 />
            已导出至 {saved}
          </div>
        )}
        {failure && <p className="danger">{failure}</p>}
      </div>
      <footer>
        {result.program && (
          <button disabled={busy} onClick={play}>
            <Play />
            从头预演
          </button>
        )}
        <button disabled={busy} onClick={close}>
          返回编辑
        </button>
        {files && (
          <button disabled={busy} className="primary" onClick={save}>
            {bundle ? <Archive /> : <Download />}
            {busy ? '正在写入…' : bundle ? '保存交付包' : '保存游戏文件'}
          </button>
        )}
      </footer>
    </SourceDialog>
  );
}

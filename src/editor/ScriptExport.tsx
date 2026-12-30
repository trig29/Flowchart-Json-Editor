import { useMemo, useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import { SourceDialog } from '../components/SourceDialog';
import type { GraphIndex } from '../domain/graph';
import type { Route } from '../domain/manuscript';
import { scriptDocument, scriptTimestamp } from '../exporters/script';
import type { ScriptFormat } from '../types/scriptExport';

export function ScriptExport({graph, route, close}: {graph: GraphIndex; route?: Route; close: () => void}) {
  const [format, setFormat] = useState<ScriptFormat>('docx');
  const [current, setCurrent] = useState(!!route);
  const [stage, setStage] = useState(true);
  const [comment, setComment] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const doc = useMemo(() => scriptDocument(graph, {route: current ? route : undefined, stage, comment}),
    [graph, route, current, stage, comment]);
  const count = doc.paragraphs.length;
  const notes = doc.paragraphs.filter(p => p.kind === 'comment').length;

  async function save() {
    if (busy || !count) return;
    setBusy(true);
    setError('');
    try {
      if (!window.electronAPI?.exportScript) throw Error('请使用更新后的桌面版导出文本剧本。');
      const result = await window.electronAPI.exportScript({...doc, timestamp:scriptTimestamp()}, format);
      if (result.success && result.path) setSaved(result.path);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return <SourceDialog title="导出文本剧本" close={() => { if (!busy) close(); }}>
    {saved ? <div className="success"><CheckCircle2/>已导出至 {saved}</div> :
      <div className="script-export">
        <fieldset disabled={busy}>
          <legend>文件格式</legend>
          <label><input type="radio" name="format" checked={format === 'docx'} onChange={() => setFormat('docx')}/>Word 文档 (.docx)</label>
          <label><input type="radio" name="format" checked={format === 'txt'} onChange={() => setFormat('txt')}/>纯文本 (.txt)</label>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>导出范围</legend>
          <label><input type="radio" name="scope" disabled={!route} checked={current} onChange={() => setCurrent(true)}/>当前阅读路径</label>
          <label><input type="radio" name="scope" checked={!current} onChange={() => setCurrent(false)}/>全部分支</label>
        </fieldset>
        <p>{current ? '只读当前选中的路线，选项文字直接接在正文里。' :
          '从主图入口展开各选项，合流后的正文只写一次。' + (!route ? '切换到剧本页可单独导出一条路径。' : '')}</p>
        <fieldset disabled={busy}>
          <legend>附加内容</legend>
          <label><input type="checkbox" checked={stage} onChange={e => setStage(e.target.checked)}/>包含演出</label>
          <label><input type="checkbox" checked={comment} onChange={e => setComment(e.target.checked)}/>包含备注</label>
        </fieldset>
        {notes > 0 && <p className="danger">将导出 {notes} 条备注。若不想分享，请取消勾选「包含备注」。</p>}
        <div className="script-summary">正文预览 <span>{count} 条</span></div>
        <div className="script-preview" tabIndex={0} key={[current,stage,comment].join()}>
          {count ? <>
            <strong>{doc.title}</strong>
            <small>{doc.timestamp}</small>
            {doc.paragraphs.map((p, i) => <div key={i} className={'excerpt-' + p.kind}
              data-level={p.branch?.level} data-tone={p.branch?.alternate ? 'green' : undefined}
              data-start={p.branch?.id !== doc.paragraphs[i-1]?.branch?.id || undefined}>
              {p.label && <b>{p.label}</b>}{p.text}
            </div>)}
          </> : <p>没有可导出的正文。请检查导出范围、入口连线和附加内容。</p>}
        </div>
        {error && <p role="alert" className="danger">{error}</p>}
      </div>}
    <footer>
      <button disabled={busy} onClick={close}>{saved ? '完成' : '取消'}</button>
      {!saved && <button disabled={busy || !count} className="primary" onClick={save}>
        <Download/>{busy ? '正在导出…' : format === 'docx' ? '导出 Word' : '导出 TXT'}
      </button>}
    </footer>
  </SourceDialog>;
}

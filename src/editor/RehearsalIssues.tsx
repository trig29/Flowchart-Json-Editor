import { handoff } from '../domain/manuscript';
import { EntryLink } from './Manuscript';
import { ArrowUpRight } from 'lucide-react';
import { useContext } from 'react';
import { SourceDialog } from '../components/SourceDialog';
import type { Issue } from '../domain/graph';
import { Tools } from './Card';
import { label } from './graph';
import './delivery.css';

export function RehearsalIssues({ issues, close }: { issues: Issue[]; close: () => void }) {
  const { graph, locate, properties, settings } = useContext(Tools);
  const notes = handoff(graph.chart);
  function jump(target: { id: string; row?: string }, names?: Issue['field']) {
    close();
    if (names) {
      if (names === 'graph') settings();
      else properties();
      return;
    }
    requestAnimationFrame(() => locate(target.id, target.row));
  }
  return (
    <SourceDialog title="预演前检查" close={close}>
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
        {issues.length > 0 && (
          <div className="export-issues">
            {issues.map((issue, i) => (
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
        <p>点击问题返回编辑。草稿仍可保存，也可以通过「交付」导出剧本文件。</p>
      </div>
      <footer>
        <button onClick={close}>返回编辑</button>
      </footer>
    </SourceDialog>
  );
}

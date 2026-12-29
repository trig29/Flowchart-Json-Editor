/// <reference types="vite/client" />
import { shortcut } from '../shortcuts';
import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { SourceDialog } from './SourceDialog';
import { version } from '../../package.json';
import writer from '../../docs/指南/编剧快速上手.txt?raw';
import developer from '../../docs/指南/开发者接收与合入.txt?raw';
import migration from '../../docs/指南/迁移与恢复.txt?raw';
import lesson from '../../docs/教学剧本/source/plot_lesson.plot.json?raw';

const guides = [
  { name: '编剧上手', text: shortcut(writer) },
  { name: '开发者合入', text: developer },
  { name: '迁移与恢复', text: migration },
];

export function Guide({ openCopy }: { openCopy: (source: string) => void }) {
  const [tab, setTab] = useState(0);
  const [open, show] = useState(false);
  return (
    <>
      <button className="recovery" onClick={() => show(true)}>
        <BookOpen />使用指南
      </button>
      {open && (
        <SourceDialog title={'使用指南 · ' + version} close={() => show(false)}>
          <div className="guide">
            <nav>
              {guides.map(({name}, i) => (
                <button key={name} aria-pressed={tab===i} className={tab===i?'chosen':''} onClick={() => setTab(i)}>{name}</button>
              ))}
            </nav>
            <article key={tab}>
              {guides[tab].text.trim().split(/\r?\n\r?\n/).map((part,i) =>
                part.length<35 && !part.includes('\n') ? <h3 key={i}>{part}</h3> : <p key={i}>{part}</p>
              )}
            </article>
            <footer>
              <small>《天台上的纸飞机》 · 首次保存时选择新路径</small>
              <button className="primary" onClick={()=>{show(false);openCopy(lesson);}}>打开教学副本</button>
            </footer>
          </div>
        </SourceDialog>
      )}
    </>
  );
}

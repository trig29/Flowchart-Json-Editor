import { useState } from 'react';
import { ArrowDown, Check } from 'lucide-react';
import type { DiagramId } from './handbook';

const diagrams = {
  stars: {
    start:'今晚去哪儿看星星？', prompt:'选一条路线', choices:['去天台','留在操场'],
    results:['章桐说「从这里看，整座城都在发光。」','章桐说「躺下来，天就大了一倍。」'],
    end:'共享段 · 远处的钟响了。两个人同时抬起头。',
  },
  visits: {
    start:'推开天文社的门',prompt:'选择来访次数的初值',choices:['初值 0','初值 1','初值 2'],
    results:['欢迎来天文社，先看看星图吧。','欢迎来天文社，先看看星图吧。','老位置给你留着呢。'],
    end:'',
  },
  key: {
    start:'去天台前，让我看一眼钥匙。',prompt:'模拟一次出示',choices:['天台钥匙','自行车钥匙','没带钥匙'],
    results:['正确 · 蓝色的钥匙扣，没错。上去吧。','错误 · 这是自行车钥匙吧？','未持有 · 钥匙还在课桌里。'],
    end:'',
  },
};

export function Diagram({ id }: {id:DiagramId}) {
  const [active,setActive]=useState(0);
  const sample=diagrams[id];
  return <figure className="hc-diagram">
    <figcaption>交互示意 · {sample.prompt}</figcaption>
    <strong>{sample.start}</strong>
    <div className="hc-paths">{sample.choices.map((choice,i)=>
      <button key={choice} aria-pressed={active===i} onClick={()=>setActive(i)}>
        {active===i && <Check/>}{choice}
      </button>)}
    </div>
    <div className="hc-output" aria-live="polite">
      {id==='visits' && <span>{active} + 1 = {active+1}　·　{active+1>=3?'达到 3 次，走熟客分支':'不足 3 次，走「其他」'}</span>}
      <ArrowDown/>{sample.results[active]}
      {sample.end && <><ArrowDown/><b>{sample.end}</b></>}
    </div>
  </figure>;
}

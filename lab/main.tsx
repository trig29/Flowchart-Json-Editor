import { createRoot } from 'react-dom/client';
import { useLayoutEffect, useRef, useState } from 'react';
import { ReactFlow, Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Canvas } from '../src/components/Canvas';
import { createFlowchart, createNode, updateNode } from '../src/models/flowchart';
import { useUndoRedo } from '../src/hooks/useUndoRedo';
import './style.css';

const text = Array.from({length:120}, (_,i) => '章桐：第 ' + (i+1) + ' 句对白。').join('\n');
const choices = ['伤感','声音','音乐','摇滚','鹅','钢琴','这里','成人','结束'];
const sample = Array.from({length:200}, (_,i) => {
  const position = {x: i === 0 ? 30 : i === 1 ? 420 : 840 + i%10*330, y: i < 2 ? 30 : Math.floor(i/10)*400};
  const label = i === 0 ? text : i === 1 ? choices.join('\n') : '段落 ' + i;
  return {id:String(i), type:'sample', position, data:{label}};
});
function Card({ id, data }: NodeProps) {
  const update = useUpdateNodeInternals();
  const [value, set] = useState(String(data.label));
  const [condition, toggle] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (input.current) {
      input.current.style.height = '0px';
      input.current.style.height = input.current.scrollHeight + 'px';
    }
    update(id);
  }, [value, condition, update, id]);
  return <article data-card={id}>
    <header>{id === '1' ? '话题选择' : '天台交谈 · ' + value.split('\n').length + ' 句'}</header>
    {id === '1' ? choices.map((item,i) => <section className="nodrag" key={item}>
      {item}
      {i===4 && <button onClick={() => toggle(!condition)}>设置条件</button>}
      {i===4 && condition && <p>已交谈的话题数 ≥ <input type="number" defaultValue={1} /></p>}
      <Handle type="source" id={'choice-'+i} position={Position.Right}/>
    </section>) : <>
      <textarea aria-label="对白" ref={input} value={value} className="nodrag nowheel" onChange={e => set(e.target.value)}
        onKeyDown={e => { if (e.nativeEvent.isComposing || e.keyCode === 229) e.stopPropagation(); }}/>
      <Handle type="source" position={Position.Bottom}/>
    </>}
  </article>;
}
const types = {sample:Card};
const noop = () => {};
function Original() {
  const {state,setState} = useUndoRedo({...createFlowchart(),nodes:sample.map(({id,position,data}) => {
    const height = id === '0' ? 3000 : id === '1' ? 420 : 100;
    const n = createNode(id, {x:position.x+150,y:position.y+height/2},{width:300,height});
    n.text = data.label;
    if (id==='1') n.connectionPoints = choices.map((_,i) => ({id:'choice-'+i,type:'output',position:{x:150,y:i*42-165}}));
    return n;
  })});
  return <Canvas flowchart={state} selectedNodeIds={new Set()} selectedEdgeId={null} connectingFrom={null}
    onNodeSelect={noop} onNodesSelect={noop} onClearSelection={noop} onEdgeSelect={noop}
    onNodeMove={(id,position)=>setState(updateNode(state,id,{position}))}
    onNodeUpdate={(id,patch)=>setState(updateNode(state,id,patch))}
    onEdgeDelete={noop} onConnectionStart={noop} onConnectionEnd={noop} onConnectionCancel={noop} />;
}
function Lab() {
  const old = location.search === '?old';
  const [draft, change] = useState('为什么突然问这个？');
  const [saved, save] = useState('');
  return <><nav>画布对照　<a href="?old">原画布</a>　<a href="?flow">React Flow</a>　·　200 节点 / 120 句 / 9 端口</nav>
    <main>{old ? <Original/> : <ReactFlow defaultNodes={sample} nodeTypes={types} defaultEdges={[]}/>}</main>
    <aside><b>开发者改稿 · 交接原型</b><p>天台第五次交谈</p>
      <textarea aria-label="修订" value={draft} onChange={e=>change(e.target.value)}/>
      <button onClick={()=>save(draft)}>生成交付预览</button>
      {saved && <pre>roof.json{'：'}{saved}{'\n'}roof_talk_5.gd{'\n'}# TODO 演出：转身 [S012]</pre>}
    </aside></>;
}
createRoot(document.getElementById('root')!).render(<Lab/>);

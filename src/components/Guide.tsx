/// <reference types="vite/client" />
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, BookOpen, ChevronDown, ChevronRight, CircleHelp, Code2,
  History, Maximize2, Search, X, LibraryBig, Lightbulb, CornerDownLeft,
} from 'lucide-react';
import { version } from '../../package.json';
import developer from '../../docs/指南/开发者接收与合入.txt?raw';
import migration from '../../docs/指南/迁移与恢复.txt?raw';
import paper from '../../docs/教学剧本/source/plot_lesson.plot.json?raw';
import { articles, chapters, questions, format, type Article } from '../help/handbook';
import { examples, createExample, type ExampleId } from '../help/examples';
import { Diagram } from '../help/Diagram';
import '../help/center.css';

const images = import.meta.glob<string>('../help/images/*.png', {eager:true,query:'?url',import:'default'});
const narrow = ['row-menu','bag','preview','delivery','rule'];
const samples = Object.keys(examples) as ExampleId[];
const appendix = {
  developer: { title: '开发者合入', text: developer },
  recovery: { title: '迁移与恢复', text: migration },
};
const extra = [
  { id:'samples', title:'示例剧本', icon:LibraryBig },
  { id:'faq', title:'常见问题', icon:CircleHelp },
  { id:'developer', title:appendix.developer.title, icon:Code2 },
  { id:'recovery', title:appendix.recovery.title, icon:History },
];

const allPages = [
  ...articles.map(a=>({id:a.id, title:a.title, group:chapters[a.chapter-1], body:format([a.intro,...a.points.flat(),a.tip,a.picture?.[1]].join(' '))})),
  ...samples.map(k=>({id:'sample-'+k, title:examples[k].title, group:'示例剧本', body:examples[k].topic+' · '+examples[k].task})),
  ...questions.map(([title,body],i)=>({id:'faq-'+i,title,body:format(body),group:'常见问题'})),
  ...Object.entries(appendix).map(([id,a])=>({id,title:a.title,body:a.text,group:'参考手册'})),
];
const lookup = (id:string) => articles.find(a=>a.id===id);
function lastPage() {
  try {return sessionStorage.getItem('plot-help-page') || 'views';} catch {return 'views';}
}
function Highlight({text, query}:{text:string;query:string}) {
  const i=text.toLowerCase().indexOf(query);
  return i<0 ? <>{text}</> : <>{text.slice(0,i)}<mark>{text.slice(i,i+query.length)}</mark>{text.slice(i+query.length)}</>;
}
const landmarks = [
  {x:14,y:32,label:'大纲',to:'desk'},
  {x:39,y:47,label:'写作区',to:'lines'},
  {x:68,y:11,label:'视图切换',to:'flow'},
  {x:96,y:11,label:'预演',to:'play'},
];
function Figure({picture, zoom, go}:{picture:NonNullable<Article['picture']>;zoom:()=>void;go:(id:string)=>void}) {
  const [image,caption]=picture;
  const tour = image==='workspace';
  return <figure className={'hc-picture'+(narrow.includes(image)?' portrait':'')+(tour?' tour':'')}>
    <div className="hc-frame">
      <button className="hc-zoom" aria-label="放大截图" onClick={zoom}>
        <img src={images['../help/images/'+image+'.png']} alt={caption}/>
        <span><Maximize2/></span>
      </button>
      {tour && landmarks.map(({x,y,label,to},i)=>
        <button key={to} className="hc-pin" title={label} aria-label={'了解'+label} onClick={()=>go(to)}
          style={{left:x+'%',top:y+'%'}}>{i+1}</button>)}
    </div>
    {tour ? <figcaption className="hc-labels">{landmarks.map(({label,to},i)=>
      <button key={to} onClick={()=>go(to)}><b>{i+1}</b>{label}</button>)}</figcaption>
      : <figcaption>{caption}</figcaption>}
  </figure>;
}
function Photo({picture, close}:{picture:NonNullable<Article['picture']>;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  return <dialog ref={dialog} className="hc-lightbox" aria-label="截图大图" onCancel={e=>{e.preventDefault();e.stopPropagation();close();}}
    onClick={close}>
    <img src={images['../help/images/'+picture[0]+'.png']} alt={picture[1]}/>
    <button onClick={close} aria-label="关闭大图"><X/></button>
  </dialog>;
}

type Props = { close:()=>void; openCopy:(source:string)=>void; dirty:boolean; savedFile:boolean };
export default function Guide({ close, openCopy, dirty, savedFile }: Props) {
  const [id,setId]=useState(lastPage);
  const article=lookup(id);
  const ref=useRef<HTMLDialogElement>(null);
  const main=useRef<HTMLDivElement>(null);
  const search=useRef<HTMLInputElement>(null);
  const [photo,zoom]=useState(false);
  const [pending,confirm]=useState<ExampleId>();
  const [expanded,expand]=useState(article?.chapter);
  const [query,filter]=useState('');
  const [back,setBack]=useState('');
  const [cursor,move]=useState(0);
  const q=query.trim().toLowerCase();
  const results=q ? allPages.filter(a=>(a.title+' '+a.group+' '+a.body).toLowerCase().includes(q))
    .sort((a,b)=>Number(b.title.toLowerCase().includes(q))-Number(a.title.toLowerCase().includes(q))) : [];
  const index=articles.findIndex(a=>a.id===id);
  const book=id==='developer'||id==='recovery'?appendix[id]:undefined;
  const sampleId=id.startsWith('sample-') ? id.slice(7) as ExampleId : undefined;
  const isFaq=id==='faq'||id.startsWith('faq-');
  const example=article?.example ?? sampleId ?? (book?'paper':undefined);

  useEffect(()=>{
    const el=ref.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    main.current?.scrollTo(0,0);
    if (!q) {
      try{sessionStorage.setItem('plot-help-page',id);}catch{ /* Optional reading position. */ }
      ref.current?.querySelector('.hc-nav [aria-current="page"]')?.scrollIntoView({block:'nearest'});
    }
  },[id,q,pending]);
  useEffect(()=>{
    if(q)main.current?.querySelector('[data-match="true"]')?.scrollIntoView({block:'nearest'});
  },[cursor,q]);

  function go(next:string) {
    setBack(q ? query : '');
    setId(next);expand(lookup(next)?.chapter);filter('');move(0);confirm(undefined);
  }
  function clear() {filter('');move(0);search.current?.focus();}
  function open(key:ExampleId) {
    if(dirty && !pending) {confirm(key);return;}
    const source=key==='paper'?paper:createExample(key);
    close();openCopy(source);
  }
  const showSample=(key:ExampleId)=><button className="primary" onClick={()=>open(key)}>
    <BookOpen/>打开教学副本
  </button>;

  return <dialog ref={ref} aria-label="帮助中心" className="help-center"
    onClick={e=>{if(e.target===e.currentTarget)close();}}
    onCancel={e=>{e.preventDefault();if(pending)confirm(undefined);else if(query)clear();else close();}}
    onKeyDown={e=>{
      e.stopPropagation();
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'&&!photo){e.preventDefault();search.current?.select();}
    }}>
    <div className="hc-head">
      <div className="hc-logo"><BookOpen/><strong>帮助中心</strong></div>
      <div className="hc-search">
        <Search/>
        <input ref={search} type="text" role="searchbox" autoComplete="off" aria-label="搜索帮助"
          placeholder="搜索功能、示例或问题" value={query}
          onChange={e=>{filter(e.target.value);move(0);confirm(undefined);setBack('');}}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing||e.keyCode===229||!results.length)return;
            if(e.key==='Enter')go(results[cursor].id);
            if(e.key==='ArrowDown'||e.key==='ArrowUp'){
              e.preventDefault();move((cursor+(e.key==='ArrowDown'?1:-1)+results.length)%results.length);
            }
          }}/>
        {query?<button onClick={clear} aria-label="清除搜索"><X/></button>:<kbd>{format('Ctrl+F')}</kbd>}
      </div>
      <button aria-label="关闭帮助中心" title="关闭帮助中心（Esc）" onClick={close}><X/></button>
    </div>
    <div className="hc-body">
      <nav aria-label="帮助目录" className="hc-nav">
        <h3>功能手册</h3>
        {chapters.map((name,i)=>{
          const open=expanded===i+1;
          const list=articles.filter(a=>a.chapter===i+1);
          return <div key={name}>
            <button className="hc-chapter" aria-expanded={open} onClick={()=>{
              if(open&&!q&&!pending)expand(undefined);else go(list[0].id);
            }}>
              <span>{String(i+1).padStart(2,'0')}</span>{name}{open?<ChevronDown/>:<ChevronRight/>}
            </button>
            {open&&<div className="hc-sub">{list.map(a=>
              <button key={a.id} aria-current={!q&&id===a.id?'page':undefined} onClick={()=>go(a.id)}>{a.title}</button>)}</div>}
          </div>;
        })}
        <hr/>
        {extra.map(({id:key,title,icon:Icon})=><button key={key}
          aria-current={!q&&(id===key||(key==='faq'&&isFaq)||(key==='samples'&&sampleId))?'page':undefined}
          onClick={()=>go(key)}><Icon/>{title}{key==='samples'&&<small>{samples.length}</small>}{key==='faq'&&<small>{questions.length}</small>}</button>)}
        <small className="hc-version">Plot Editor　{version}　·　离线</small>
      </nav>
      <div className="hc-reader">
        <div className="hc-content" ref={main} tabIndex={0}>
          {back && !q && !pending && <button className="hc-back" onClick={()=>{filter(back);move(0);search.current?.focus();}}><ArrowLeft/>返回搜索结果</button>}
          {pending ? <div className="hc-confirm">
            <BookOpen/><h2>打开《{examples[pending].title}》？</h2>
            <p>{savedFile?'会先保存当前文件的修改。':'当前未保存的内容会保留在「恢复草稿」里。'}教学副本没有绑定文件，首次保存时请选择新位置。</p>
            <div><button onClick={()=>confirm(undefined)}>取消</button><button className="primary" onClick={()=>open(pending)}>打开副本</button></div>
          </div> : q ? <>
            <div className="hc-crumb" aria-live="polite">搜索结果　/　{results.length} 项</div>
            {!results.length && <><h2>没有找到相关内容</h2><p>试试「旁白」「跳转」「备份」或「模拟背包」。</p><button className="hc-link" onClick={clear}>清除搜索</button></>}
            {results.map((a,i)=>{
              const start=Math.max(0,a.body.toLowerCase().indexOf(q)-20);
              return <button key={a.id} className="hc-result" data-match={i===cursor} onClick={()=>go(a.id)}>
                <strong><Highlight text={a.title} query={q}/><small>{a.group}</small></strong>
                <span>{start>0?'…':''}<Highlight text={a.body.slice(start,start+84)} query={q}/></span>
              </button>;
            })}
          </> : article ? <article>
            <div className="hc-crumb">功能手册<ChevronRight/>{chapters[article.chapter-1]}</div>
            <h2>{article.title}</h2><p className="hc-intro">{format(article.intro)}</p>
            {article.diagram && <Diagram id={article.diagram} key={article.id}/>}
            <div className="hc-description">
              {article.picture && <Figure picture={article.picture} go={go} zoom={()=>zoom(true)}/>}
              <dl>{article.points.map(([title,body])=><div key={title}><dt>{format(title)}</dt><dd>{format(body)}</dd></div>)}</dl>
            </div>
            {article.tip && <div className="hc-tip"><Lightbulb/>{format(article.tip)}</div>}
            <div className="hc-practice"><strong>试一试 · {examples[article.example].title}</strong><p>{examples[article.example].task}</p></div>
            <div className="hc-paging">
              {index>0&&<button onClick={()=>go(articles[index-1].id)}><ArrowLeft/>上一篇</button>}
              <button onClick={()=>go(articles[index+1]?.id ?? 'samples')}>{articles[index+1]?.title ?? '示例剧本'}<ArrowRight/></button>
            </div>
          </article> : isFaq ? <>
            <div className="hc-crumb">问题排查</div><h2>常见问题</h2>
            {questions.map(([title,answer,to],i)=><details key={id+i} open={id==='faq-'+i}
              ref={el=>{if(el&&id==='faq-'+i)requestAnimationFrame(()=>el.scrollIntoView({block:'nearest'}));}}>
              <summary>{title}</summary><p>{format(answer)}</p>
              <button className="hc-link" onClick={()=>go(to)}>{lookup(to)?.title ?? '迁移与恢复'}<ArrowRight/></button>
            </details>)}
          </> : book ? <article>
            <div className="hc-crumb">参考手册</div><h2>{book.title}</h2>
            {book.text.trim().split(/\r?\n\r?\n/).map((part,i)=>part.length<35&&!part.includes('\n')?<h3 key={i}>{part}</h3>:<p key={i}>{format(part)}</p>)}
          </article> : <>
            <div className="hc-crumb">可编辑 · 可预演</div><h2>示例剧本</h2>
            <p className="hc-intro">每次打开都会生成一份独立练习稿。改动不会覆盖内置示例。</p>
            {samples.map((key,i)=><div key={key} className={'hc-sample'+(key===sampleId?' chosen':'')}
              ref={el=>{if(el&&key===sampleId)requestAnimationFrame(()=>el.scrollIntoView({block:'nearest'}));}}>
              <div><small>{String(i+1).padStart(2,'0')}　{examples[key].topic}</small>
              <h3>{examples[key].title}</h3><p>{examples[key].task}</p></div>
              <button className="hc-link" aria-label={'打开副本 · '+examples[key].title} onClick={()=>open(key)}>打开副本<ArrowRight/></button>
            </div>)}
          </>}
        </div>
        {example&&!q&&!pending&&<div className="hc-footer">
          <div><small>配套示例</small><b>{examples[example].title}</b></div>{showSample(example)}
        </div>}
        {q && <div className="hc-footer hc-hints"><span>↑ ↓　选择结果</span><span><CornerDownLeft/> 打开</span><span>Esc　清除搜索</span></div>}
      </div>
    </div>
    {photo&&article?.picture&&<Photo picture={article.picture} close={()=>zoom(false)}/>}
  </dialog>;
}

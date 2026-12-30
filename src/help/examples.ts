import { createFlowchart } from '../models/flowchart';
import { pageChart, pages } from '../domain/logic';
import { arrange } from '../editor/layout';
import { addGraph, addOption, insert, jumpGraph, line, link, patch, type CardKind } from '../editor/graph';
import type { Node, Row } from '../models/types';
import { serializePlot } from '../domain/document';

export const examples = {
  school: { title: '放学以后', topic: '对白、演出与备注', task: '把第一句的说话人清空，再预演。它会变成旁白，演出会停下等你，备注不会出现。' },
  stars: { title: '今晚的星空', topic: '选择与汇合', task: '分别选「去天台」和「留在操场」。两人看星星的位置变了，最后都能听见同一声钟响。' },
  visits: { title: '第几次来这里', topic: '计数、状态与判断', task: '先按默认初值预演，再把「来访次数」改成 2 并重演。进门时先加 1，第三次就能听到熟客招呼。' },
  chat: { title: '聊点什么', topic: '只选一次、循环与跨图', task: '聊完一个话题后回到选择，刚才的话题会消失。两个都聊过才会出现「问明天的事」，告别会切换到另一张图。' },
  key: { title: '遗失的钥匙', topic: '物品与模拟背包', task: '先空手试一次，再勾选「天台钥匙」并重演。试着出示其他物品，再回退并出示目标物品。' },
  radio: { title: '广播结束之前', topic: '自动播放与句内提示', task: '留意第一句的 bell 提示。两句对白自动推进，遇到演出行仍会停下来等你点「继续」。' },
  paper: { title: '天台上的纸飞机', topic: '完整交接练习', task: '从「交付」选择「导出 Word 文档」，预览全部分支，检查汇合后的句子是否只出现一次。' },
} as const;
export type ExampleId = keyof typeof examples;

// Use the editor's own operations so examples follow the same ID and wiring rules as user drafts.
export function createExample(id: Exclude<ExampleId, 'paper'>) {
  let c = createFlowchart(examples[id].title);
  c.plot.event.map = 'school';
  c.plot.event.name = 'lesson_' + id;
  const root = c.nodes[0].id;
  const say = (text: string, actor = '') => line('dialogue', text, actor);
  const edit = (key: string, fields: Partial<Node>) => { c = patch(c, key, fields); };
  const connect = (from: string, to: string) => { c = link(c, from, to); };
  const node = (key: string) => c.nodes.find(n => n.id === key)!;
  function add(from: string, tag: CardKind, rows?: Row[]) {
    const result = insert(c, tag, { x: 400, y: 100 }, from, undefined, rows);
    c = result.chart;
    return result.id;
  }
  function passage(from: string, name: string, ...rows: Row[]) {
    const key = add(from, 'passage', rows);
    edit(key, { text: name });
    return key;
  }
  function choose(from: string, text: string, labels: string[]) {
    const key = add(from,'choiceFlag');
    edit(key,{ text });
    for (let i = 2; i < labels.length; i++) c = addOption(c,node(key)).chart;
    const options = node(key).optionOrder!;
    options.forEach((k,i) => edit(k,{text:labels[i]}));
    return { key, options };
  }
  switch (id) {
    case 'school':
      passage(root, '值日生', say('你怎么还没走？', '章桐'), say('门外的雨还没停。'),
        line('stage','何云销从书包里抽出一把折叠伞，撑开。'), say('走吧，挤一挤。', '何云销'),
        line('comment','伞是两个人第一次见面时借的，下一场再揭晓。'));
      break;
    case 'stars': {
      const start = passage(root,'放学后的约定',say('今晚去哪儿看星星？','何云销'));
      const { options: [roof,ground] } = choose(start,'选一个观星点',['去天台','留在操场']);
      const a = passage(roof,'天台',say('从这里看，整座城都在发光。','章桐'));
      const b = passage(ground,'操场',say('躺下来，天就大了一倍。','章桐'));
      const end = passage(a,'钟声',say('远处的钟响了。两个人同时抬起头。'));
      connect(b,end);
      break;
    }
    case 'visits': {
      c.plot.variables = [{id:'visits',name:'来访次数',initial:0}];
      const start=passage(root,'推门',say('推开天文社的门，一阵纸墨香扑面而来。'));
      const action=add(start,'action');
      edit(action,{actions:[{ref:'visits',op:'add',value:1}]});
      const gate=add(action,'condition');
      const [regular,other]=node(gate).optionOrder!;
      edit(regular,{text:'第三次及以后',when:{mode:'all',terms:[{ref:'visits',op:'>=',value:3}]}});
      passage(regular,'熟客',say('老位置给你留着呢。','章桐'));
      passage(other,'新客',say('欢迎来天文社，先看看星图吧。','章桐'));
      break;
    }
    case 'chat': {
      c.plot.variables = [{id:'talks',name:'已聊话题',initial:0}];
      const start=passage(root,'等车',say('车还有一会儿才来。聊点什么？','何云销'));
      const {key,options:[a,b,tomorrow,bye]}=choose(start,'站台闲聊',['聊社团','聊晚饭','问明天的事','告别']);
      for(const [i,k] of [a,b].entries()){
        edit(k,{once:true,actions:[{ref:'talks',op:'add',value:1}]});
        const reply=passage(k,i?'晚饭':'社团',say(i?'我妈说今晚包馄饨。':'望远镜修好了，明天就能用。','章桐'));
        connect(reply,key);
      }
      edit(tomorrow,{once:true,when:{mode:'all',terms:[{ref:'talks',op:'>=',value:2}]}});
      const reply=passage(tomorrow,'约定',say('明天带一碗馄饨来吧。我们边吃边看星星。','何云销'));
      connect(reply,key);
      const jump=add(bye,'jump');
      c=addGraph(c,'告别','lesson_chat_bye','bye').chart;
      c=jumpGraph(c,jump,'bye');
      passage(c.nodes.find(n=>n.graphId==='bye'&&n.tag==='root')!.id,'车来了',say('车来了。明天见！','章桐'));
      break;
    }
    case 'key': {
      c.plot.resources.items = [{id:'roof_key',name:'天台钥匙',gameId:'roof_key'}];
      c.plot.variables=[{id:'key',name:'天台钥匙',initial:false,binding:'item',itemId:'roof_key',gameId:'roof_key'}];
      const start=passage(root,'门卫室',say('去天台前，让我看一眼钥匙。','门卫'));
      const present=add(start,'present');
      edit(present,{itemRef:'key'});
      const [right,wrong,missing]=node(present).optionOrder!;
      passage(right,'正确',say('蓝色的钥匙扣，没错。上去吧。','门卫'));
      passage(wrong,'错误',say('这是自行车钥匙吧？','门卫'));
      passage(missing,'未持有',say('我摸遍口袋，才想起钥匙还在课桌里。'));
      break;
    }
    case 'radio': {
      const start=passage(root,'最后一分钟',
        {...say('晚钟响了。这里是校园广播站。','章桐'),duration:3,cue:'bell',cueNote:'说到「晚钟」时响一声钟。'},
        {...say('最后一首歌，送给还没有回家的人。','章桐'),duration:2},
        line('stage','何云销伸手把话筒推近了一点。'),say('也送给你。','何云销'));
      edit(start,{automatic:true});
      break;
    }
  }
  const placed = new Map(pages(c).flatMap(p => arrange(pageChart(c,p.id)).nodes.map(n=>[n.id,n] as const)));
  return serializePlot({...c,nodes:c.nodes.map(n=>placed.get(n.id) ?? n)});
}

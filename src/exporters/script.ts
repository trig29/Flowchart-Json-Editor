import { lines, type GraphIndex } from '../domain/graph';
import { destinations } from '../domain/logic';
import { followRoute, routeTo, type Route } from '../domain/manuscript';
import type { Node } from '../models/types';
import type { ScriptDocument, ScriptParagraph } from '../types/scriptExport';

interface ReadingOptions {
  route?: Route;
  stage: boolean;
  comment: boolean;
}

export function scriptTimestamp(now = new Date()) {
  const pad = (v: number) => String(v).padStart(2, '0');
  return '生成时间　' + [now.getFullYear(), pad(now.getMonth()+1), pad(now.getDate())].join('-') +
    ' ' + [now.getHours(), now.getMinutes(), now.getSeconds()].map(pad).join(':');
}

function ordinal(n: number) {
  const digits = '零一二三四五六七八九';
  if (n < 10) return digits[n];
  if (n >= 100) return String(n);
  return (n < 20 ? '' : digits[Math.floor(n / 10)]) + '十' + (n % 10 ? digits[n % 10] : '');
}

function body(node: Node, { stage, comment }: ReadingOptions): ScriptParagraph[] {
  const result: ScriptParagraph[] = [];
  for (const row of lines(node)) {
    const text = row.text.trim();
    if (!text) continue;
    if (row.kind === 'comment') {
      if (comment) result.push({kind:'comment', label:'【备注】', text:text.replace(/^【备注】\s*/, '')});
    } else if (row.kind === 'stage') {
      if (stage) result.push({kind:'stage', text:/^（[\s\S]*）$/.test(text) ? text : '（' + text + '）'});
    } else {
      result.push({kind:'dialogue', label:row.actor?.trim() ? row.actor.trim() + '：' : undefined, text:row.text});
    }
  }
  return result;
}

interface Context {
  parent?: Context;
  depth: number;
  branch?: ScriptParagraph['branch'];
}

// On merging, retain just the enclosing options shared by every incoming path.
function common(a: Context, b: Context) {
  while (a.depth > b.depth) a = a.parent!;
  while (b.depth > a.depth) b = b.parent!;
  while (a !== b) { a = a.parent!; b = b.parent!; }
  return a;
}

function allBranches(g: GraphIndex, options: ReadingOptions) {
  const out = destinations(g.chart);
  const labels = new Map<string, { label: string; index: number }>();
  for (const n of g.cards) {
    const choices = g.options(n);
    if (!choices.length) continue;
    const type = n.tag === 'condition' ? '条件' : n.tag === 'present' ? '结果' : '选项';
    out.set(n.id, choices.map((choice, index) => {
      labels.set(choice.id, {label: type + ordinal(index + 1) + '　', index});
      return choice.id;
    }));
  }

  // Include option nodes in reverse postorder so even empty options have a place
  // in the manuscript, and a shared continuation follows its branches only once.
  const start = routeTo(g).start;
  const order: Node[] = [];
  const pending: {id: string; finish?: boolean}[] = [{id:start}];
  const seen = new Set<string>();
  while (pending.length) {
    const {id, finish} = pending.pop()!;
    const node = g.all.get(id);
    if (!node) continue;
    if (finish) { order.push(node); continue; }
    if (seen.has(id)) continue;
    seen.add(id);
    pending.push({id, finish:true});
    for (const target of out.get(id) ?? []) pending.push({id:target});
  }

  const paragraphs: ScriptParagraph[] = [];
  const contexts = new Map<string, Context>([[start, {depth:0}]]);
  let serial = 0;
  seen.clear();
  for (const node of order.reverse()) {
    const {id} = node;
    seen.add(id);
    let context = contexts.get(id)!;
    if (node.tag === 'option') {
      const choice = labels.get(id);
      const branch = {id:++serial, level:context.depth ? 2 as const : 1 as const, alternate:!!(choice && choice.index % 2)};
      context = {depth:context.depth+1, parent:context, branch};
      paragraphs.push({kind:'option', label:choice?.label ?? '选项　', text:node.text.trim() || '（未填写）', branch});
    }
    for (const p of body(node, options)) paragraphs.push({...p, branch:context.branch});
    for (const target of out.get(id) ?? []) {
      if (seen.has(target)) {
        const text = g.all.get(target)?.optionOrder?.length ? '（返回选项）' : '（回到上文）';
        paragraphs.push({kind:'direction', text, branch:context.branch});
      } else {
        const previous = contexts.get(target);
        contexts.set(target, previous ? common(previous, context) : context);
      }
    }
  }
  return paragraphs;
}

export function scriptDocument(g: GraphIndex, options: ReadingOptions): ScriptDocument {
  const {route} = options;
  const doc: ScriptDocument = {
    title:g.chart.plot.title.trim() || '未命名剧本',
    timestamp:scriptTimestamp(),
    scope:route ? '当前阅读路径' : '全部分支',
    paragraphs:[],
  };
  if (!route) return {...doc, paragraphs:allBranches(g, options)};

  // Follow the editor's actual reading path, including disconnected drafts.
  const {path, loop} = followRoute(g, route);
  for (const {node, selected} of path) {
    for (const p of body(node, options)) doc.paragraphs.push(p);
    const choice = selected && g.all.get(selected);
    if (choice && choice.text.trim()) doc.paragraphs.push({kind:'dialogue', text:choice.text.trim()});
  }
  if (loop && doc.paragraphs.length) {
    const text = g.all.get(loop)?.optionOrder?.length ? '（返回选项）' : '（回到上文）';
    doc.paragraphs.push({kind:'direction', text});
  }
  return doc;
}

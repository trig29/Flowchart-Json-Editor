import { z } from 'zod';
import type { Flowchart, Node, Edge } from '../models/types';
import { normalizeNode } from '../models/nodeTag';
import { newHeader, readV2, reconcileIds, serializePlot } from './document';

export type Migration = {
  kind: 'migration'; chart: Flowchart; report: string[]; suggestions: string[];
};
export type OpenResult = Migration | { kind: 'current'; chart: Flowchart }
  | { kind: 'future'; version: number; source: string };

const coord = z.object({ x: z.number().finite(), y: z.number().finite() });
const id = z.string().min(1);
const meta = z.record(z.unknown()).optional();
const legacy = z.object({
  nodes: z.array(z.object({
    id, tag: z.enum(['root','dialogue','option','comment','choiceFlag']).optional(),
    text: z.string().optional(), actor: z.string().optional(), metadata: meta,
    position: coord.optional(), backgroundColor: z.string().optional(),
    size: z.object({ width: z.number().positive(), height: z.number().positive() }).optional(),
    connectionPoints: z.array(z.object({ id, type: z.enum(['input','output']), position: coord })).optional(),
  })),
  edges: z.array(z.object({
    id: id.optional(), sourceNodeId: id, targetNodeId: id, sourcePointId: id.optional(),
    targetPointId: id.optional(), color: z.string().optional(), metadata: meta,
  })),
  viewState: coord.extend({ scale: z.number().positive() }).optional(), metadata: meta,
});

function migrate(raw: unknown, title: string): Migration {
  const parsed = legacy.safeParse(raw);
  if (!parsed.success) throw Error('旧版流程图损坏 · ' + parsed.error.issues[0].path.join('.'));
  const old = parsed.data;
  const report: string[] = [];
  const nodes = old.nodes.map<Node>(item => {
    const n = normalizeNode(item);
    if (item.backgroundColor) n.backgroundColor = item.backgroundColor;
    if (item.text !== undefined) n.text = item.text;
    return n;
  });
  const index = new Map(nodes.map(n => [n.id, n]));
  if (index.size !== nodes.length) throw Error('旧图有重复节点 ID，无法确定连线归属');
  const roots = nodes.filter(n => n.tag === 'root');
  if (!roots.length) {
    const root = normalizeNode({ tag: 'root', id: index.has('root') ? crypto.randomUUID() : 'root', position: {x: 400,y: 100} });
    nodes.unshift(root);
    index.set(root.id, root);
    report.push('缺少开始节点，已补入独立入口，请手动连接。');
  }
  for (const extra of roots.slice(1)) {
    extra.tag = 'comment';
    report.push('多个入口，保留第一个。其余入口作为备注 · ' + extra.id);
  }

  const port = (nodeId: string, type: 'input' | 'output', key?: string) => {
    const n = index.get(nodeId);
    if (!n) throw Error('旧连线缺少节点 · ' + nodeId);
    const found = n.connectionPoints.find(p => p.type === type && p.id === key);
    if (found) return found.id;
    const candidates = n.connectionPoints.filter(p => p.type === type);
    if (key || candidates.length !== 1) report.push('请复核连线端口 · ' + nodeId + ' / ' + (key ?? type));
    if (candidates.length) return candidates[0].id;
    const pointId = crypto.randomUUID();
    n.connectionPoints.push({ id: pointId, type, position: { x: 0, y: n.size.height / (type === 'input' ? -2 : 2) } });
    return pointId;
  };
  const edges = old.edges.map<Edge>(e => ({
    ...e, id: e.id ?? crypto.randomUUID(),
    sourcePointId: port(e.sourceNodeId, 'output', e.sourcePointId),
    targetPointId: port(e.targetNodeId, 'input', e.targetPointId),
  }));
  for (const n of nodes) {
    const out = edges.filter(e => e.sourceNodeId === n.id);
    const options = out.filter(e => index.get(e.targetNodeId)?.tag === 'option');
    if (n.tag === 'choiceFlag') n.childCount = out.length;
    if (n.tag === 'option' && !out.length) {
      n.explicitEnd = true;
      report.push('无后继的旧选项按结束处理 · ' + n.text);
    }
    if ((options.length && options.length !== out.length) ||
        (out.length > 1 && (!options.length || n.tag === 'option' || n.tag === 'comment')) ||
        (n.tag === 'choiceFlag' && !options.length) ||
        (n.tag === 'option' && edges.filter(e => e.targetNodeId === n.id).length !== 1) ||
        new Set(out.map(e => e.targetNodeId)).size !== out.length)
      report.push('存在歧义连接，已保留原连线，请复核 · ' + n.id);
  }
  const chart = reconcileIds({
    plot: newHeader(title), nodes, edges, metadata: old.metadata, viewState: old.viewState,
  }, true);
  // Validate before offering to save. Never rewrite the input during conversion.
  readV2(JSON.parse(serializePlot(chart)));
  return { kind: 'migration', chart, report,
    suggestions: nodes.filter(n => n.tag === 'comment' && /^\s*(?:【演出】|演出)/.test(n.text)).map(n => n.id) };
}

export function openSource(source: string, name = '未命名流程图'): OpenResult {
  let raw: unknown;
  try { raw = JSON.parse(source.replace(/^\uFEFF/, '')); }
  catch { throw Error('文件损坏，无法解析 JSON。可尝试打开上次保存的 .bak 副本。'); }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    if ('schemaVersion' in raw || 'format' in raw) {
      if (!('format' in raw) || raw.format !== 'plot-editor' || !('schemaVersion' in raw))
        throw Error('文件格式或版本标识无效');
      if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > 2)
        return { kind: 'future', version: raw.schemaVersion, source };
      return { kind: 'current', chart: readV2(raw) };
    }
    if ('nodes' in raw || 'edges' in raw) return migrate(raw, name.replace(/(\.plot)?\.json$/i, ''));
    if (Object.values(raw).some(v => Array.isArray(v) && Array.isArray(v[0])))
      throw Error('这是游戏对白 JSON，请打开可编辑的 .plot.json 源文件。');
  }
  throw Error('无法识别此文件，请选择流程图源文件。');
}

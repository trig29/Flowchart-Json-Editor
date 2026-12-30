import archiver from 'archiver';
import { basename } from 'node:path';
import { writeFile } from 'node:fs/promises';
import type { ScriptDocument, ScriptFormat, ScriptParagraph } from '../src/types/scriptExport';
import { replace } from './storage';
import { checkWindowsName } from './windows';

const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns = 'http://schemas.openxmlformats.org';
const word = ns + '/wordprocessingml/2006/main';
const rel = ns + '/officeDocument/2006/relationships';
const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
const contentTypes = xml + `<Types xmlns="${ns}/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="${mime}.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="${mime}.styles+xml"/>
</Types>`;
function relationships(entries: [string, string][]) {
  return xml + `<Relationships xmlns="${ns}/package/2006/relationships">` +
    entries.map(([type, part], i) =>
      `<Relationship Id="rId${i+1}" Type="${rel}/${type}" Target="${part}.xml"/>`).join('') + '</Relationships>';
}

const serif = process.platform === 'win32' ? 'SimSun' : 'Songti SC';
const sans = process.platform === 'win32' ? 'Microsoft YaHei' : 'PingFang SC';
const font = (face: string) => `<w:rFonts w:ascii="${face}" w:hAnsi="${face}" w:eastAsia="${face}"/>`;
const styles = xml + `<w:styles xmlns:w="${word}">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/><w:qFormat/>
    <w:pPr><w:keepLines/><w:spacing w:before="0" w:after="0" w:line="420" w:lineRule="auto"/></w:pPr>
    <w:rPr>${font(serif)}<w:color w:val="151515"/><w:sz w:val="22"/><w:lang w:eastAsia="zh-CN"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr>
    <w:rPr>${font(sans)}<w:b/><w:color w:val="000000"/><w:sz w:val="36"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle">
    <w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
    <w:pPr><w:keepNext/><w:spacing w:line="240" w:lineRule="auto"/><w:jc w:val="left"/></w:pPr>
    <w:rPr>${font(sans)}<w:color w:val="606974"/><w:sz w:val="18"/></w:rPr>
  </w:style>
  <w:style w:type="character" w:styleId="Speaker">
    <w:name w:val="角色名"/><w:rPr>${font(sans)}<w:b/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Stage">
    <w:name w:val="演出"/><w:basedOn w:val="Normal"/>
    <w:rPr><w:i/><w:color w:val="5B626C"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Option">
    <w:name w:val="选项"/><w:basedOn w:val="Normal"/>
    <w:rPr>${font(sans)}<w:b/><w:color w:val="343754"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Note">
    <w:name w:val="备注"/><w:basedOn w:val="Normal"/>
    <w:rPr><w:color w:val="963E43"/><w:sz w:val="20"/></w:rPr>
  </w:style>
</w:styles>`;

function run(value: string, properties = '') {
  const text = value.replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\r\n?|\n|\t/g, s => '</w:t>' + (s === '\t' ? '<w:tab/>' : '<w:br/>') + '<w:t xml:space="preserve">');
  return '<w:r>' + (properties ? '<w:rPr>' + properties + '</w:rPr>' : '') +
    '<w:t xml:space="preserve">' + text + '</w:t></w:r>';
}

const style = {dialogue:'Normal', option:'Option', comment:'Note', stage:'Stage', direction:'Stage'};
function paragraph(p: ScriptParagraph, i: number, all: ScriptParagraph[]) {
  const next = all[i + 1];
  const branch = p.branch;
  const same = branch?.id === next?.branch?.id;
  // Keep a branch together where it fits. Don't chain the last line into the
  // next option or the continuation, which would push both onto another page.
  const keep = next && (branch ? same || (next.branch && next.branch.level > branch.level)
    : same && (p.kind === 'comment' || i >= all.length - 4));
  const after = branch && !same ? 240 : next?.kind === 'option' ? 200 : 0;
  let props = `<w:pStyle w:val="${style[p.kind]}"/>` + (keep ? '<w:keepNext/>' : '');
  if (branch) {
    const color = branch.alternate ? '86B7B3' : 'A6ADCE';
    props += `<w:pBdr><w:left w:val="single" w:sz="12" w:space="20" w:color="${color}"/></w:pBdr>`;
  }
  props += `<w:spacing w:after="${after}"/>`;
  if (branch) props += `<w:ind w:left="${branch.level === 2 ? 1720 : 860}"/>`;
  const prefix = p.kind === 'dialogue' ? '<w:rStyle w:val="Speaker"/>' : p.kind === 'comment' ? '<w:b/>' : '';
  return '<w:p><w:pPr>' + props + '</w:pPr>' + (p.label ? run(p.label, prefix) : '') + run(p.text) + '</w:p>';
}

function blank(height: number) {
  return `<w:p><w:pPr><w:keepNext/><w:spacing w:line="${height}" w:lineRule="exact"/></w:pPr></w:p>`;
}

export async function scriptBytes(doc: ScriptDocument, format: ScriptFormat) {
  const { title, timestamp, paragraphs } = doc;
  if (format === 'txt') {
    const lines = [title, '', timestamp, '', ''];
    paragraphs.forEach((p, i) => {
      const indent = '　　'.repeat(p.branch?.level === 2 ? 2 : p.branch ? 1 : 0);
      if (i && p.branch?.id !== paragraphs[i-1].branch?.id) lines.push('');
      lines.push(indent + (p.label ?? '') + p.text.replace(/\r\n?|\n/g, '\n' + indent));
    });
    return Buffer.from('\uFEFF' + (lines.join('\n') + '\n').replace(/\r\n?|\n/g, '\r\n'));
  }
  const document = xml + `<w:document xmlns:w="${word}"><w:body>
    <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr>${run(title)}</w:p>
    ${blank(240)}
    <w:p><w:pPr><w:pStyle w:val="Subtitle"/></w:pPr>${run(timestamp)}</w:p>
    ${blank(320)}${blank(320)}
    ${paragraphs.map(paragraph).join('')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1417" w:right="1814" w:bottom="1417" w:left="1814" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr></w:body></w:document>`;
  const archive = archiver('zip');
  const chunks: Buffer[] = [];
  const done = new Promise<void>((resolve, reject) => {
    archive.on('data', chunk => chunks.push(chunk));
    archive.on('end', resolve).on('error', reject).on('warning', reject);
  });
  archive.append(contentTypes, {name:'[Content_Types].xml'});
  archive.append(relationships([['officeDocument','word/document']]), {name:'_rels/.rels'});
  archive.append(relationships([['styles','styles']]), {name:'word/_rels/document.xml.rels'});
  archive.append(styles, {name:'word/styles.xml'});
  archive.append(document, {name:'word/document.xml'});
  await Promise.all([done, archive.finalize()]);
  return Buffer.concat(chunks);
}

export async function saveScript(file: string, doc: ScriptDocument, format: ScriptFormat) {
  if (format !== 'docx' && format !== 'txt') throw Error('剧本格式无效');
  const suffix = '.' + format;
  const exact = file.toLowerCase().endsWith(suffix);
  const target = exact ? file : file + suffix;
  if (process.platform === 'win32') checkWindowsName(basename(target));
  const data = await scriptBytes(doc, format);
  // The system overwrite prompt only covers the exact path chosen in the dialog.
  if (exact) await replace(target, data);
  else await writeFile(target, data, {flag:'wx'});
  return target;
}

export type ScriptFormat = 'docx' | 'txt';
export interface ScriptParagraph {
  kind: 'dialogue' | 'stage' | 'comment' | 'option' | 'direction';
  label?: string;
  text: string;
  branch?: { id: number; level: 1 | 2; alternate: boolean };
}
export interface ScriptDocument {
  title: string;
  timestamp: string;
  scope: '当前阅读路径' | '全部分支';
  paragraphs: ScriptParagraph[];
}

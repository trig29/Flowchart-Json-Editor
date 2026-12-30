import { line } from '../src/editor/graph';
import type { Row } from '../src/models/types';
export function parseScript(text: string): Row[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((s) => s.trim())
    .map((s) => {
      const note = s.match(
        /^\s*(?:【(演出|开发备注|创作备注|备注|旁白)】|(演出|开发备注|创作备注|备注|旁白)\s*[：:])\s*(.*)$/
      );
      if (note) {
        const k = note[1] || note[2];
        return line(
          k === '旁白' ? 'dialogue' : k === '演出' ? 'stage' : 'comment',
          note[3]
        );
      }
      const speech = s.match(/^\s*([^：:\n]{1,24}?)\s*[：:]\s*(.*)$/);
      return speech ? line('dialogue', speech[2], speech[1].trim()) : line('dialogue', s);
    });
}

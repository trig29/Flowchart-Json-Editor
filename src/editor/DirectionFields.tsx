import { useContext } from 'react';
import type { Node, Row } from '../models/types';
import { Tools } from './Card';
import { lines, setLines } from './graph';

export function DirectionFields({ node, row }: { node: Node; row: Row }) {
  const { type, begin, finish } = useContext(Tools);
  const update = (change: Partial<Row>) =>
    type((c) =>
      setLines(
        c,
        node,
        lines(node).map((r) => (r.id === row.id ? { ...r, ...change } : r))
      )
    );
  const props = { onFocus: begin, onBlur: finish };
  return (
    <div className="direction">
      <label>
        单句时长（秒）
        <input
          {...props}
          type="number"
          min="0"
          step="0.1"
          placeholder="跟随整段模式"
          value={row.duration ?? ''}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            if (!e.target.value || (Number.isFinite(n) && n >= 0))
              update({ duration: e.target.value ? n : undefined });
          }}
        />
      </label>
      <label>
        句内演出 cue
        <input
          {...props}
          placeholder="如 owl"
          value={row.cue ?? ''}
          onChange={(e) => update({ cue: e.target.value || undefined })}
        />
      </label>
      <label>
        时机与提示
        <input
          {...props}
          placeholder="如 说到猫头鹰时切镜"
          value={row.cueNote ?? ''}
          onChange={(e) => update({ cueNote: e.target.value || undefined })}
        />
      </label>
    </div>
  );
}

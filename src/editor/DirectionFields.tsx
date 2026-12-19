import { useContext } from 'react';
import type { Node, Row, Portrait } from '../models/types';
import { Tools } from './Card';
import { lines, setLines } from './graph';

export function DirectionFields({ node, row }: { node: Node; row: Row }) {
  const { graph, type, edit, begin, finish } = useContext(Tools);
  const actors = graph.chart.plot.resources.actors;
  const update = (change: Partial<Row>, instant = false) =>
    (instant ? edit : type)((c) =>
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
      {(['left', 'right'] as const).map((side, i) => {
        const p = row[side];
        const set = (portrait?: Portrait, instant = false) => update({ [side]: portrait }, instant);
        const name = i ? '右侧立绘' : '左侧立绘';
        return (
          <div key={side}>
            <label>
              {name}
              <select
                value={!p ? 'keep' : 'clear' in p ? 'clear' : 'set'}
                onChange={(e) =>
                  set(
                    e.target.value === 'keep'
                      ? undefined
                      : e.target.value === 'clear'
                        ? { clear: true }
                        : { actor: '', face: '' },
                    true
                  )
                }
              >
                <option value="keep">保持</option>
                <option value="set">设置</option>
                <option value="clear">清除</option>
              </select>
            </label>
            {p && 'actor' in p && (
              <>
                {actors.length > 0 && (
                  <select
                    aria-label={name + '资料'}
                    value={p.ref ?? ''}
                    onChange={(e) => {
                      const a = actors.find((a) => a.id === e.target.value);
                      set({ ...p, actor: a?.gameId || '', ref: a?.id }, true);
                    }}
                  >
                    <option value="">手填角色键</option>
                    {actors.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  {...props}
                  aria-label={name + '角色键'}
                  placeholder="角色键"
                  disabled={!!p.ref}
                  value={p.actor}
                  onChange={(e) => set({ ...p, actor: e.target.value })}
                />
                <input
                  {...props}
                  aria-label={name + '表情键'}
                  placeholder="表情键（可空）"
                  value={p.face}
                  onChange={(e) => set({ ...p, face: e.target.value })}
                />
              </>
            )}
          </div>
        );
      })}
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

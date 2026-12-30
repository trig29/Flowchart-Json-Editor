import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Play, RotateCcw, X } from 'lucide-react';
import type { Program } from '../compiler';
import { advance, LIMIT, type Frame, type Values } from './player';

// The game estimates reading time from visible characters and punctuation.
export function readingTime(text: string) {
  return (
    1 +
    Array.from(text.replace(/\[\/?[a-z][^\]]*\]/gi, '')).reduce(
      (total, c) => total + (c === '…' ? 5 : '，、：,:'.includes(c) ? 7 : '。！？~.!?'.includes(c) ? 10 : 1),
      0
    ) *
      0.05
  );
}
export type Replay = { program: Program; frames: Frame[]; overrides?: Values };
export function start(program: Program): Replay {
  return { program, frames: [advance(program)] };
}

export function Rehearsal({
  session,
  set,
  close,
  editHere,
}: {
  session: Replay;
  set: (v: Replay) => void;
  close: () => void;
  editHere: (id: string, row?: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [paused, pause] = useState(false);
  const { program, frames } = session;
  const frame = frames[frames.length - 1];
  const { step } = frame;
  const source = [...frames].reverse().find(f => f.step)?.step?.source;
  const [mock, setMock] = useState<Values>(() => new Map(program.variables.map((v) => [v.id, v.initial])));
  function restart() {
    pause(false);
    set({ program, frames: [advance(program, undefined, undefined, mock)], overrides: mock });
  }
  const back = () => {
    pause(true);
    set({ ...session, frames: frames.slice(0, -1) });
  };
  const limited = frames.length >= LIMIT;
  const canNext = !!step && !('branches' in step) && !limited;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const next = (value?: number) => {
    if (!limited) set({ ...session, frames: [...frames, advance(program, frame, value)] });
  };
  const part = program.sections[frame.section];
  const delay = step?.kind === 'dialogue'
    ? (step.duration ?? (step.automatic ? readingTime(step.text) : undefined))
    : undefined;
  useEffect(() => {
    if (delay === undefined || paused || !canNext) return;
    const timer = setTimeout(() => next(), Math.min(delay * 1000, 2147483647));
    return () => clearTimeout(timer);
  }, [frame, paused, delay, canNext]);
  return (
    <dialog
      className="rehearsal"
      ref={ref}
      onCancel={close}
      onKeyDown={(e) => {
        e.stopPropagation();
        if ((e.target as HTMLElement).closest('input,select')) return;
        if (e.key === 'ArrowLeft' && frames.length > 1) back();
        if (e.key === 'ArrowRight' && canNext) next();
      }}
    >
      <header>
        <Play />
        剧情预演
        <button onClick={close} title="退出预演">
          <X />
        </button>
      </header>
      <section>
        <small>第 {frames.length} 步{part?.title ? ' · ' + part.title : ''}</small>
        {limited ? (
          <h3>已到预演步数上限，请回退或重新开始。</h3>
        ) : frame.stopped ? (
          <h3>{frame.stopped}</h3>
        ) : !step ? (
          <h3>剧情结束</h3>
        ) : 'branches' in step ? (
          <>
            <h3>
              {step.kind === 'present'
                ? '出示物品 · ' + program.variables.find((v) => v.id === step.item)?.name
                : '请选择'}
            </h3>
            {step.branches.map((b, i) => (
              <button className="preview-option" key={b.value} onClick={() => next(b.value)}>
                <b>{i + 1}</b>
                {step.kind === 'present' ? ['出示目标物品', '出示其他物品'][i] : b.text}
              </button>
            ))}
          </>
        ) : (
          <>
            <h3 className={step.kind}>{step.kind === 'stage' ? '演出 · ' + step.stageId : step.actor || '旁白'}</h3>
            <p>{step.text}</p>
          </>
        )}
        {step?.kind === 'dialogue' && step.cue && (
          <aside className="cue-note">
            cue · {step.cue}　{step.cueNote}
          </aside>
        )}
        {delay !== undefined && (
          <button onClick={() => pause(!paused)}>
            {paused ? '恢复自动播放' : '暂停自动播放'} · {Number(delay.toFixed(2))} 秒
          </button>
        )}
      </section>
      {program.variables.length > 0 && (
        <details className="sim">
          <summary>变量与模拟背包</summary>
          <div>当前值 · 修改模拟初值后从起点重演</div>
          {program.variables.map((v) => (
            <label key={v.id}>
              <span>
                {v.binding === 'item' ? '背包 · ' : ''}
                {v.name}{' '}
                <b>
                  {typeof v.initial === 'boolean' ? (frame.values.get(v.id) ? '是' : '否') : frame.values.get(v.id)}
                </b>
              </span>
              {typeof v.initial === 'boolean' ? (
                <input
                  type="checkbox"
                  checked={!!mock.get(v.id)}
                  onChange={(e) => setMock(new Map(mock).set(v.id, e.target.checked))}
                />
              ) : (
                <input
                  type="number"
                  value={Number(mock.get(v.id))}
                  onChange={(e) => {
                    if (Number.isSafeInteger(+e.target.value)) setMock(new Map(mock).set(v.id, +e.target.value));
                  }}
                />
              )}
            </label>
          ))}
          <button onClick={restart}>应用模拟值并重演</button>
        </details>
      )}
      {source && <button className="edit-source" onClick={() => editHere(source.id, source.row)}>
        编辑此处
      </button>}
      <footer>
        <button
          title="重新开始"
          onClick={() => {
            restart();
          }}
        >
          <RotateCcw />
        </button>
        <button disabled={frames.length < 2} onClick={back}>
          <ArrowLeft />
          上一步
        </button>
        {canNext && (
          <button className="primary" onClick={() => next()}>
            {step.kind === 'stage' ? '继续' : '下一句'}
            <ArrowRight />
          </button>
        )}
        {(!step || limited) && (
          <button className="primary" onClick={close}>
            返回编辑
          </button>
        )}
      </footer>
    </dialog>
  );
}

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Play, RotateCcw, X } from 'lucide-react';
import type { Program } from '../compiler';
import { advance, LIMIT, type Frame } from './player';

export type Replay = { program: Program; frames: Frame[] };
export function start(program: Program): Replay {
  return { program, frames: [advance(program)] };
}

export function Rehearsal({
  session,
  set,
  close,
}: {
  session: Replay;
  set: (v: Replay) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [skip, setSkip] = useState(false);
  const { program, frames } = session;
  const frame = frames[frames.length - 1];
  const { step } = frame;
  const limited = frames.length >= LIMIT;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const next = (value?: number, ignore = skip) => {
    if (!limited) set({ program, frames: [...frames, advance(program, frame, value, ignore)] });
  };
  const part = program.sections[frame.section];
  return (
    <dialog
      className="rehearsal"
      ref={ref}
      onCancel={close}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'ArrowLeft' && frames.length > 1) set({ program, frames: frames.slice(0, -1) });
        if (e.key === 'ArrowRight' && step && step.kind !== 'choice') next();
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
        <small>
          第 {frames.length} 步　{part?.title || (part?.block !== undefined ? '对白块 ' + part.block : '')}
        </small>
        {limited ? (
          <h3>已到预演步数上限，请回退或重新开始。</h3>
        ) : !step ? (
          <h3>{frame.stopped || '剧情结束'}</h3>
        ) : step.kind === 'choice' ? (
          <>
            <h3>请选择</h3>
            {step.branches.map((b, i) => (
              <button className="preview-option" key={b.value} onClick={() => next(b.value)}>
                <b>{i + 1}</b>
                {b.text}
              </button>
            ))}
          </>
        ) : (
          <>
            <h3 className={step.kind}>{step.kind === 'stage' ? '演出 · ' + step.stageId : step.actor || '旁白'}</h3>
            <p>{step.text}</p>
          </>
        )}
      </section>
      <label>
        <input
          type="checkbox"
          checked={skip}
          onChange={(e) => {
            setSkip(e.target.checked);
            if (e.target.checked && step?.kind === 'stage') next(undefined, true);
          }}
        />{' '}
        跳过演出
      </label>
      <footer>
        <button
          title="重新开始"
          onClick={() => {
            setSkip(false);
            set(start(program));
          }}
        >
          <RotateCcw />
        </button>
        <button disabled={frames.length < 2} onClick={() => set({ program, frames: frames.slice(0, -1) })}>
          <ArrowLeft />
          上一步
        </button>
        {step && step.kind !== 'choice' && !limited && (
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

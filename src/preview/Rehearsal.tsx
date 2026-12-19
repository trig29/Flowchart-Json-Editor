import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Play, RotateCcw, X } from 'lucide-react';
import type { Program } from '../compiler';
import { advance, LIMIT, type Frame, type Values } from './player';

export type Replay = { program: Program; frames: Frame[]; overrides?: Values };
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
  const [mock, setMock] = useState<Values>(() => new Map(program.variables.map((v) => [v.id, v.initial])));
  function restart() {
    set({ program, frames: [advance(program, undefined, undefined, skip, mock)], overrides: mock });
  }
  const back = (i: number) => set({ ...session, frames: frames.slice(0, i + 1) });
  const limited = frames.length >= LIMIT;
  const canNext = !!step && !('branches' in step) && !limited;
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const next = (value?: number, ignore = skip) => {
    if (!limited) set({ ...session, frames: [...frames, advance(program, frame, value, ignore)] });
  };
  const part = program.sections[frame.section];
  return (
    <dialog
      className="rehearsal"
      ref={ref}
      onCancel={close}
      onKeyDown={(e) => {
        e.stopPropagation();
        if ((e.target as HTMLElement).closest('input,select')) return;
        if (e.key === 'ArrowLeft' && frames.length > 1) back(frames.length - 2);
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
        <small>
          {part?.key} · 第 {frames.length} 步　
          {part?.title || (part?.block !== undefined ? '对白块 ' + part.block : '')}
        </small>
        {limited ? (
          <h3>已到预演步数上限，请回退或重新开始。</h3>
        ) : frame.stopped ? (
          <h3>{frame.stopped}</h3>
        ) : !step ? (
          <h3>{frame.stopped || '剧情结束'}</h3>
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
      <details className="sim">
        <summary>访问记录 · {frames.length}</summary>
        {frames.map((f, i) => (
          <button key={i} disabled={i === frames.length - 1} onClick={() => back(i)}>
            {i + 1} · {program.sections[f.section]?.key}{' '}
            {f.step
              ? 'text' in f.step
                ? f.step.text.slice(0, 22)
                : f.step.kind === 'present'
                  ? '出示物品'
                  : '选择'
              : '结束'}
          </button>
        ))}
      </details>
      <footer>
        <button
          title="重新开始"
          onClick={() => {
            restart();
          }}
        >
          <RotateCcw />
        </button>
        <button disabled={frames.length < 2} onClick={() => back(frames.length - 2)}>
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

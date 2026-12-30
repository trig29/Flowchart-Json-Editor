import { useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type MenuPoint = { id: string; x: number; y: number };

export function RowMenu({ point, close, children }: { point: MenuPoint; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current!;
    const original = document.activeElement;
    menu.style.left = Math.max(8, Math.min(point.x, innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(point.y, innerHeight - menu.offsetHeight - 8)) + 'px';
    const items = [...menu.querySelectorAll('button')];
    items.forEach(b => b.setAttribute('role','menuitem'));
    items[0]?.focus({preventScroll:true});
    const dismiss = (e: Event) => {
      if (!(e.target instanceof Node && menu.contains(e.target))) close();
    };
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        close();
        if (original instanceof HTMLElement) original.focus({preventScroll:true});
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const index = items.findIndex(item => item === document.activeElement);
        items[(index + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length]?.focus();
      }
    };
    window.addEventListener('pointerdown',dismiss,true);
    window.addEventListener('scroll',dismiss,true);
    window.addEventListener('resize',dismiss);
    window.addEventListener('keydown',key,true);
    return () => {
      window.removeEventListener('pointerdown',dismiss,true);
      window.removeEventListener('scroll',dismiss,true);
      window.removeEventListener('resize',dismiss);
      window.removeEventListener('keydown',key,true);
    };
  }, [point]);
  return createPortal(<div ref={ref} role="menu" aria-label="行操作" className="line-context"
    onContextMenu={e=>e.preventDefault()} onClick={e=>{e.stopPropagation();close();}}>
    {children}
  </div>, document.body);
}

// A gap is numbered 0..length. Compute the final index after taking the source out.
export function useRowDrag(move: (from:number, to:number)=>void) {
  const [drag, setDrag] = useState<{ from:number; gap:number }>();
  const source = useRef<number>();
  const clear = () => {source.current = undefined; setDrag(undefined);};
  const target = (e: DragEvent<HTMLElement>, index: number) => {
    const box = e.currentTarget.getBoundingClientRect();
    return index + Number(e.clientY >= box.top + box.height / 2);
  };
  function handle(i:number, title:string, enabled=true) {
    return {
      draggable:enabled,
      title: enabled ? '拖动排序' : undefined,
      onDragStart(e:DragEvent<HTMLElement>) {
        if (!enabled) return;
        source.current = i;
        e.dataTransfer.effectAllowed='move';
        e.dataTransfer.setData('application/x-plot-row',String(i));
        const ghost = document.createElement('div');
        ghost.className='line-ghost';
        ghost.textContent=title;
        document.body.appendChild(ghost);
        e.dataTransfer.setDragImage(ghost,16,16);
        requestAnimationFrame(()=>ghost.remove());
        setDrag({from:i,gap:i});
      },
      onDragEnd: clear,
    };
  }
  function row(i:number) {
    const before = drag && drag.gap < drag.from && drag.gap === i;
    const after = drag && drag.gap > drag.from + 1 && drag.gap === i + 1;
    return {
      'data-moving': drag?.from===i || undefined,
      'data-insert': before ? 'before' : after ? 'after' : undefined,
      onDragOver(e:DragEvent<HTMLElement>) {
        if (source.current===undefined) return;
        e.preventDefault();
        e.dataTransfer.dropEffect='move';
        const gap=target(e,i);
        setDrag(old=>old && old.gap!==gap ? {...old,gap} : old);
      },
      onDrop(e:DragEvent<HTMLElement>) {
        const from=source.current;
        if (from===undefined) return;
        e.preventDefault();
        const gap=target(e,i);
        const to=gap>from?gap-1:gap;
        clear();
        if(from!==to)move(from,to);
      }
    };
  }
  return {handle,row};
}

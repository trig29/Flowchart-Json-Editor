import { ChevronDown } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ActorProps {
  actors: string[];
  value: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onEnter?: () => void;
}

export function ActorInput({ actors, value, onChange, onFocus, onBlur, onEnter }: ActorProps) {
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const composing = useRef(false);
  const [preedit, setPreedit] = useState<string>();
  // Snapshot existing names so editing this row can't suggest its own partial input.
  const [names, setNames] = useState<string[]>([]);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const matches = query === null ? [] : names.filter(name =>
    !query || (name !== value && name.toLowerCase().includes(query))
  );
  const open = matches.length > 0;

  function show(filter: string | null) {
    setActive(-1);
    setQuery(filter);
  }

  function commit(text: string) {
    if (text !== value) onChange(text);
    show(text.trim().toLowerCase() || null);
  }

  function choose(name: string) {
    if (name !== value) onChange(name);
    show(null);
  }

  // Render outside the transformed canvas and scrolling inspector, at screen scale.
  useLayoutEffect(() => {
    if (!open) return;
    const anchor = input.current!;
    const popup = list.current!;
    const rect = anchor.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const flip = below < Math.min(210, popup.scrollHeight + 2) && above > below;
    popup.style.width = Math.max(152, rect.width) + 'px';
    popup.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8)) + 'px';
    popup.style.maxHeight = Math.min(210, flip ? above : below) + 'px';
    if (flip) popup.style.bottom = window.innerHeight - rect.top + 5 + 'px';
    else popup.style.top = rect.bottom + 5 + 'px';

    const close = (event: Event) => {
      if (event.target instanceof Node && popup.contains(event.target)) return;
      show(null);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('wheel', close, { capture: true, passive: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('wheel', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <span className="actor-field">
      <input
        ref={input}
        className={onEnter ? 'actor' : undefined}
        placeholder={onEnter ? '旁白' : '留空为旁白'}
        autoComplete="off"
        role="combobox"
        aria-label="说话人"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={open && active >= 0 ? id + '-' + active : undefined}
        value={preedit ?? value}
        onFocus={() => {
          setNames(actors);
          onFocus();
        }}
        onBlur={() => {
          composing.current = false;
          setPreedit(undefined);
          show(null);
          setNames([]);
          onBlur();
        }}
        onClick={() => {
          if (!composing.current) show(open ? null : '');
        }}
        onCompositionStart={e => {
          composing.current = true;
          setPreedit(e.currentTarget.value);
          show(null);
        }}
        onCompositionEnd={e => {
          composing.current = false;
          setPreedit(undefined);
          if (e.currentTarget.value !== value) commit(e.currentTarget.value);
        }}
        onChange={e => {
          if (composing.current || (e.nativeEvent as InputEvent).isComposing) {
            setPreedit(e.target.value);
            show(null);
          } else {
            setPreedit(undefined);
            commit(e.target.value);
          }
        }}
        onKeyDown={e => {
          if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) {
            e.stopPropagation();
            return;
          }
          if (e.key === 'Escape' && open) {
            e.preventDefault();
            e.stopPropagation();
            show(null);
          } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && names.length) {
            e.preventDefault();
            e.stopPropagation();
            const count = open ? matches.length : names.length;
            if (!open) setQuery('');
            setActive(e.key === 'ArrowDown' ? (active + 1) % count : (active <= 0 ? count : active) - 1);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (open && active >= 0) choose(matches[active]);
            else show(null);
            onEnter?.();
          }
        }}
      />
      {names.length > 0 && !preedit && !value && <ChevronDown aria-hidden="true" />}
      {open && createPortal(
        <div
          ref={list}
          role="listbox"
          aria-label="角色候选"
          id={id}
          className="actor-options"
          onMouseDown={e => e.preventDefault()}
          onClick={e => e.stopPropagation()}
        >
          {matches.map((name, index) => (
            <div
              role="option"
              id={id + '-' + index}
              key={name}
              title={name}
              aria-selected={index === active}
              onMouseMove={() => setActive(index)}
              onClick={() => choose(name)}
            >
              {name}
            </div>
          ))}
        </div>, document.body
      )}
    </span>
  );
}

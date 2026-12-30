import { useRef, useState, type ComponentPropsWithoutRef } from 'react';

type Props = Omit<ComponentPropsWithoutRef<'textarea'>, 'value' | 'onChange'> & {
  value: string;
  onText: (text: string) => void;
  measure?: (el: HTMLTextAreaElement | null) => void;
};

// Keep the IME's pre-edit string out of the graph, local drafts and undo transactions.
export function ComposedText({ value, onText, measure, ...props }: Props) {
  const composing = useRef(false);
  const [draft, show] = useState<string>();
  return <textarea {...props} ref={measure} value={draft ?? value}
    onCompositionStart={e => { composing.current = true; show(e.currentTarget.value); }}
    onCompositionEnd={e => {
      composing.current = false;
      show(undefined);
      if (value !== e.currentTarget.value) onText(e.currentTarget.value);
    }}
    onChange={e => {
      if (composing.current || (e.nativeEvent as InputEvent).isComposing) show(e.target.value);
      else {
        show(undefined);
        if (value !== e.target.value) onText(e.target.value);
      }
    }}
    onKeyDown={e => {
      if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) e.stopPropagation();
      else props.onKeyDown?.(e);
    }}
  />;
}

import { useEffect, useRef } from 'react';
import type { TextSpan } from '../types/audit';

interface SpanHighlightedTextProps {
  text: string;
  modelKey: 'model_a' | 'model_b';
  activeSpan: TextSpan | null;
}

export function SpanHighlightedText({ text, modelKey, activeSpan }: SpanHighlightedTextProps) {
  const markRef = useRef<HTMLElement | null>(null);

  const matchesTarget =
    activeSpan !== null &&
    activeSpan.target_model === modelKey &&
    activeSpan.start_char >= 0 &&
    activeSpan.end_char <= text.length &&
    text.slice(activeSpan.start_char, activeSpan.end_char) === activeSpan.quote;

  useEffect(() => {
    if (matchesTarget && markRef.current) {
      markRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [matchesTarget, activeSpan]);

  if (!matchesTarget || !activeSpan) {
    return (
      <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-800">
        {text}
      </pre>
    );
  }

  const before = text.slice(0, activeSpan.start_char);
  const highlighted = text.slice(activeSpan.start_char, activeSpan.end_char);
  const after = text.slice(activeSpan.end_char);

  return (
    <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-800">
      {before}
      <mark
        ref={markRef}
        data-testid={`highlighted-span-${modelKey}`}
        className="bg-amber-200/80 text-slate-950 rounded-xs px-0.5 ring-1 ring-amber-500"
      >
        {highlighted}
      </mark>
      {after}
    </pre>
  );
}

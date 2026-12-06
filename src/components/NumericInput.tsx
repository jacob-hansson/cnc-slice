import { useEffect, useState } from 'react';

export interface NumericInputProps {
  value: number;
  onChange: (val: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  placeholder?: string;
  /** Value to commit if the user clears the field completely and leaves it empty (defaults to 0 when allowed by min) */
  emptyFallback?: number;
}

/**
 * CAD-grade numeric input:
 * - Lets you clear the field completely (backspace to empty) and type a fresh number cleanly
 *   without the old value snapping back and turning "5" -> "510".
 * - Allows typing "0", ".5", "-10", etc. smoothly before clamping min/max on blur/Enter.
 * - Syncs automatically when external controls update `value`.
 */
export function NumericInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  className = '',
  placeholder,
  emptyFallback,
}: NumericInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const clamp = (n: number) => {
    let out = n;
    if (min !== undefined && out < min) out = min;
    if (max !== undefined && out > max) out = max;
    return out;
  };

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      const fb =
        emptyFallback !== undefined
          ? emptyFallback
          : min !== undefined && min > 0
          ? min
          : 0;
      const clamped = clamp(fb);
      onChange(clamped);
      setDraft(String(clamped));
      return;
    }
    const parsed = parseFloat(trimmed);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = clamp(parsed);
    onChange(clamped);
    setDraft(String(clamped));
  };

  return (
    <input
      type="number"
      inputMode="decimal"
      value={draft}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      onFocus={(e) => {
        setFocused(true);
        // Select current text on click/tab so typing a new number immediately replaces it!
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() === '' || raw === '-' || raw === '.' || raw === '-.') {
          return;
        }
        const parsed = parseFloat(raw);
        if (!Number.isNaN(parsed)) {
          // Only push live update if within bounds (otherwise wait for blur so typing "10" with min=2 works!)
          if (
            (min === undefined || parsed >= min) &&
            (max === undefined || parsed <= max)
          ) {
            onChange(parsed);
          }
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commitDraft(draft);
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(String(value));
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}

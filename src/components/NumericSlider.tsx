import { useState } from 'react';
import styles from './NumericSlider.module.css';

type Props = {
  label: string;
  value: number | null;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Suggested slider limits for properties that also accept values beyond the track. */
  rangeMin?: number;
  rangeMax?: number;
  step?: number;
  disabled?: boolean;
  commitOnBlur?: boolean;
  onEnter?: () => void;
  placeholder?: number;
};

export function NumericSlider({label, value, onChange, min, max, rangeMin = -20, rangeMax = 20,
  step = 0.01, disabled, commitOnBlur, onEnter, placeholder}: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const current = value ?? placeholder ?? min ?? 0;
  const span = Math.max(1, (max ?? rangeMax) - (min ?? rangeMin));
  const low = min ?? rangeMin - span * Math.max(0, Math.ceil((rangeMin - current) / span));
  const high = max ?? rangeMax + span * Math.max(0, Math.ceil((current - rangeMax) / span));
  // Retain the track under the pointer when dragging an outlying value back into its usual range.
  const [dragRange, setDragRange] = useState<[number, number] | null>(null);
  const clamp = (n: number) => Math.max(min ?? -Infinity, Math.min(max ?? Infinity, n));
  return <span className={styles.control}>
    <input type="range" aria-label={label + '滑动调整'} disabled={disabled || low === high}
      min={dragRange?.[0] ?? low} max={dragRange?.[1] ?? high} step={step} value={current}
      onPointerDown={e => {setDragRange([low, high]); e.currentTarget.setPointerCapture?.(e.pointerId);}}
      onLostPointerCapture={() => setDragRange(null)}
      onChange={e => {setDraft(null); onChange(e.currentTarget.valueAsNumber);}} />
    <input type="number" aria-label={label} disabled={disabled} min={min} max={max} step="any"
      placeholder={placeholder?.toString()} value={draft ?? value ?? ''}
      onChange={e => {
        const n = e.currentTarget.valueAsNumber;
        setDraft(e.currentTarget.value);
        if (!commitOnBlur && Number.isFinite(n) && n === clamp(n)) onChange(n);
      }}
      onBlur={e => {
        const n = e.currentTarget.valueAsNumber;
        if (Number.isFinite(n) && clamp(n) !== value) onChange(clamp(n));
        setDraft(null);
      }}
      onKeyDown={e => {if (e.key === 'Enter') {e.currentTarget.blur(); onEnter?.();}}} />
  </span>;
}

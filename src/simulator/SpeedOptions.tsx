import { SPEED_PRESETS } from './animation';

/** Preserve custom values from imported saves and the inspector's continuous slider. */
export function SpeedOptions({ value }: { value?: number }) {
  const speeds = value !== undefined && !SPEED_PRESETS.includes(value)
    ? [...SPEED_PRESETS, value].sort((a,b) => a-b)
    : SPEED_PRESETS;
  return speeds.map(speed => <option key={speed} value={speed}>{speed}×</option>);
}

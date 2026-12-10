import type { SimCard } from './types';

export type CardTransform = Pick<SimCard, 'x' | 'y' | 'z' | 'rx' | 'ry' | 'rz' | 's' | 'o'>;

const fields = [
  ['x', 'X 位置', 0.1], ['y', 'Y 位置', 0.1], ['z', 'Z 位置', 0.1],
  ['rx', '旋转 X (°)', 1], ['ry', '旋转 Y (°)', 1], ['rz', '旋转 Z (°)', 1],
  ['s', '缩放', 0.05], ['o', '不透明度', 0.05],
] as const;

export function CardTransformFields({ value, onChange }: {
  value: CardTransform;
  onChange: (patch: Partial<CardTransform>) => void;
}) {
  return fields.map(([key, label, step]) => {
    const rotation = key.startsWith('r');
    return (
      <label className="sim-field" key={key}>
        <span>{label}</span>
        <input type="number" step={step} min={key === 'o' ? 0 : undefined} max={key === 'o' ? 1 : undefined}
          value={rotation ? Number((value[key] * 180 / Math.PI).toFixed(4)) : value[key]}
          onChange={(event) => {
            let n = Number(event.target.value);
            if (!Number.isFinite(n)) return;
            if (rotation) n *= Math.PI / 180;
            if (key === 'o') n = Math.max(0, Math.min(1, n));
            onChange({ [key]: n });
          }}
        />
      </label>
    );
  });
}

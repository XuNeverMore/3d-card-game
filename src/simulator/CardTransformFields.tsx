import type { SimCard } from './types';
import { PropertyInput } from './PropertyInput';

export type CardTransform = Pick<SimCard, 'x' | 'y' | 'z' | 'rx' | 'ry' | 'rz' | 's' | 'o'>;

const fields = [
  ['x', 'X 位置'], ['y', 'Y 位置'], ['z', 'Z 位置'],
  ['rx', '旋转 X (°)'], ['ry', '旋转 Y (°)'], ['rz', '旋转 Z (°)'],
  ['s', '缩放'], ['o', '不透明度'],
] as const;

export function CardTransformFields({ value, onChange }: {
  value: CardTransform;
  onChange: (patch: Partial<CardTransform>) => void;
}) {
  return fields.map(([key, label]) => <div className="sim-field" key={key}>
    <span>{label}</span>
    <PropertyInput target="card" property={key} label={label} value={value[key]}
      commit={n => onChange({[key]:n})}/>
  </div>);
}

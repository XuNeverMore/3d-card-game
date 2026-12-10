import { expect, it } from 'vitest';
import { exitProgress, exitStages } from '../src/fx/exitStages';
import type { ExitFxId } from '../src/fx/catalog';
import { resolveFxParams } from '../src/fx/params';

for (const id of Object.keys(exitStages) as ExitFxId[]) {
  it(id + ' 的各段可独立缩短，固定停顿长度保持一致', () => {
    for (const selected of exitStages[id]) {
      if (!selected.key) continue;
      const params = resolveFxParams(id, { [selected.key]: 2 });
      expect(params).not.toHaveProperty('speed');
      let start = 0, elapsed = 0;
      for (const segment of exitStages[id]) {
        const duration = (segment.end - start) / (segment === selected ? 2 : 1);
        expect(exitProgress(id, elapsed + duration / 2, params)).toBeCloseTo((start + segment.end) / 2);
        elapsed += duration;
        start = segment.end;
      }
      expect(exitProgress(id, elapsed, params)).toBeCloseTo(1);
    }
  });
}

it('旧速度补全缺失的阶段参数', () => {
  expect(resolveFxParams('shatter', { speed: 2, crackSpeed: 0.5 })).toEqual({ crackSpeed: 0.5, fallSpeed: 2 });
});

import { describe, expect, it } from 'vitest';
import { CARD_FX_PARAMS, fxParamSpecs, resolveFxParams, clampFxParam, formatFxParam } from '../src/fx/params';
import { SAND_SWEEP_ID, BURN_AWAY_ID, ARC_LIGHT_ID } from '../src/fx/catalog';
import { validateSave } from '../src/simulator/saveContract';

describe('特效参数表', () => {
  it('每个参数的范围合法、默认值在范围内、key 不重复', () => {
    for (const [id, specs] of Object.entries(CARD_FX_PARAMS)) {
      expect(specs && specs.length, `${id} 应有参数`).toBeGreaterThan(0);
      const keys = new Set<string>();
      for (const spec of specs!) {
        expect(keys.has(spec.key), `${id}.${spec.key} 重复`).toBe(false);
        keys.add(spec.key);
        if (spec.kind === 'range') {
          expect(spec.min).toBeLessThan(spec.max);
          expect(spec.default).toBeGreaterThanOrEqual(spec.min);
          expect(spec.default).toBeLessThanOrEqual(spec.max);
          expect(spec.step).toBeGreaterThan(0);
        } else {
          expect(spec.default).toMatch(/^#[0-9a-fA-F]{6}$/);
        }
      }
    }
  });

  it('沙化提供侵蚀速度、风力、密度、大小与颜色', () => {
    expect(fxParamSpecs(SAND_SWEEP_ID).map((s) => s.key)).toEqual(['speed', 'wind', 'density', 'size', 'color']);
    expect(fxParamSpecs(BURN_AWAY_ID).map((s) => s.key)).toEqual(['speed']);
    expect(fxParamSpecs(ARC_LIGHT_ID)[0]).toMatchObject({ key: 'speed', min: 0.25, max: 3 });
    expect(fxParamSpecs(undefined)).toEqual([]);
  });
});

describe('参数解析', () => {
  it('缺省时用参数表默认值', () => {
    expect(resolveFxParams(SAND_SWEEP_ID)).toMatchObject({
      speed: 1, wind: 1, density: 1, size: 1, color: '#d9b96b',
    });
  });

  it('卡片显式值优先于保存的默认值', () => {
    const saved = { [SAND_SWEEP_ID]: { speed: 1.8, wind: 1.4 } };
    expect(resolveFxParams(SAND_SWEEP_ID, { speed: 2.2 }, saved)).toMatchObject({ speed: 2.2, wind: 1.4 });
  });

  it('越界值被收敛到声明范围，非法颜色回落默认色', () => {
    const params = resolveFxParams(SAND_SWEEP_ID, { speed: 99, wind: -5, density: 0, color: 'red' });
    expect(params.speed).toBe(2.5);
    expect(params.wind).toBe(0.4);
    expect(params.density).toBe(0.3);
    expect(params.color).toBe('#d9b96b');
  });

  it('不认识的参数不会带进结果', () => {
    expect(resolveFxParams(SAND_SWEEP_ID, { bogus: 3 })).not.toHaveProperty('bogus');
  });

  it('数值与颜色按各自规则格式化', () => {
    const [speed, , , , color] = fxParamSpecs(SAND_SWEEP_ID);
    expect(formatFxParam(speed, 1.5)).toBe('1.50×');
    expect(formatFxParam(color, '#d9b96b')).toBe('#d9b96b');
    expect(clampFxParam(speed, Number.NaN)).toBe(1);
  });
});

describe('存档契约', () => {
  const stageCard = {
    id: 'c1', card: { id: 'k1', name: '测试卡', kind: 'person' },
    x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, s: 1, o: 1,
  };

  it('接受卡片上的 cardFxParams', () => {
    const state = { cards: [{ ...stageCard, cardFx: SAND_SWEEP_ID, cardFxParams: { speed: 2, color: '#d9b96b' } }] };
    expect(validateSave({ state })).toEqual([]);
  });

  it('拒绝非数字/非字符串的参数值', () => {
    const state = { cards: [{ ...stageCard, cardFxParams: { speed: true } }] };
    expect(validateSave({ state })).not.toEqual([]);
  });
});

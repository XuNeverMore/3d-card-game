// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { createRoot, extend, type Catalogue } from '@react-three/fiber';
import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { CardMesh } from '../src/three/CardMesh';
import { CardEffectTime, FrameBusContext } from '../src/three/bus';
import { CARD_FX, isCardFx, type CardFxId } from '../src/fx/catalog';
import { bindingDuration, isOnceCardFx } from '../src/fx/cardFx';
import type { FxParamValues } from '../src/fx/params';

vi.mock('../src/three/cardTexture', async (load) => ({
  ...await load<typeof import('../src/three/cardTexture')>(),
  getCardCanvas: () => document.createElement('canvas'),
  getBackCanvas: () => document.createElement('canvas'),
  loadDeckStyles: vi.fn(),
  loadBackStyles: vi.fn(),
}));
vi.mock('../src/three/glowEdge', () => ({
  makeGlowCanvas: () => document.createElement('canvas'), GLOW_BAND: 0,
}));

extend(THREE as unknown as Catalogue);
const card = { id: 'preview', name: '预览', kind: 'person' } as const;

async function setup(id: CardFxId, params?: FxParamValues) {
  const root = createRoot(document.createElement('canvas'));
  const scene = new THREE.Scene();
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn() };
  await root.configure({ scene, gl, frameloop: 'never' });
  const bus = { state: null, time: 0, delta: 0 };
  const binding = { id, repeat: 2, params };
  return {
    cycle: bindingDuration(binding) / 2,
    async frame(time?: number, replay = 0) {
      let store!: ReturnType<typeof root.render>;
      await act(async () => {
        store = root.render(<FrameBusContext.Provider value={bus}>
          <CardEffectTime.Provider value={time}>
            <CardMesh card={card} cardSingleFx={binding} cardFxReplayKey={replay} palette="ink"
              showGlow={false} selected={false} hovered={false} focusPose={null}
              onSelect={vi.fn()} onInfo={vi.fn()} onHover={vi.fn()} />
          </CardEffectTime.Provider>
        </FrameBusContext.Provider>);
      });
      store.getState().advance(time ?? 0);
      const surfaces: THREE.Mesh[] = [];
      scene.traverseVisible((node) => {
        if (node instanceof THREE.Mesh && node.geometry.getAttribute('position')?.count > 0) surfaces.push(node);
      });
      return surfaces;
    },
    bus,
    close: () => act(async () => root.unmount()),
  };
}

const singleIds = CARD_FX.map(fx => fx.id).filter(isCardFx).filter(isOnceCardFx);
it.each(singleIds)('时间轴上的 %s 有可绘制卡面，播完恢复，回拖可再现', async (id) => {
  const stage = await setup(id, id === 'particle-dissolve' ? { releaseSpeed: 2, driftSpeed: 2 } : { speed: 2 });
  try {
    const first = await stage.frame(0.1);
    if (id === 'arc-light') {
      const slash = first.map(mesh => mesh.material).find(material => material instanceof THREE.ShaderMaterial);
      expect(slash?.uniforms.uTime.value).toBeCloseTo(0.2);
    }
    const [restored] = await stage.frame(2 * stage.cycle);
    expect(restored?.geometry).toBeInstanceOf(THREE.ExtrudeGeometry);
    expect(Array.isArray(restored.material) && restored.material[4]).toHaveProperty('map.isCanvasTexture', true);
    if (id === 'arc-light') {
      expect(first).toContain(restored);
    } else {
      expect(first).not.toContain(restored);
      const replacement = first.find(mesh => mesh.castShadow);
      expect(replacement?.geometry.drawRange.count).toBeGreaterThan(0);
      if (id === 'burn-away' || id === 'devour') expect(replacement?.material).toBe(restored.material);
      expect(await stage.frame(stage.cycle + 0.1)).toContain(replacement);
      expect(replacement?.geometry.drawRange.count).toBeGreaterThan(0);
    }
  } finally {
    await stage.close();
  }
});

it('特效库自由播放结束后重播，从原卡面切回沙化卡面', async () => {
  const stage = await setup('sand-sweep');
  try {
    stage.bus.delta = 2 * stage.cycle;
    const [restored] = await stage.frame();
    expect(restored?.geometry).toBeInstanceOf(THREE.ExtrudeGeometry);
    stage.bus.delta = 0.1;
    const replay = await stage.frame(undefined, 1);
    expect(replay).not.toContain(restored);
    expect(replay.some(mesh => mesh.geometry instanceof THREE.PlaneGeometry)).toBe(true);
  } finally {
    await stage.close();
  }
});

'use client';

/** 特效预览的统一入口：卡牌特效走 DOM 组件，场景特效走独立的 R3F 小场景。 */
import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import type { Card, EffectId } from '../core/schema';
import { EffectLayer, type EffectInstance } from '../three/effects';
import { PALETTE_LIGHT, SCENE_AMBIENT, TIME_LIGHT } from '../three/lighting';
import { isCardFx, isSceneFx, PARTICLE_DISSOLVE_ID, SAND_SWEEP_ID, BURN_AWAY_ID, ICE_SHATTER_ID, BLOOD_SPLASH_ID, BLOOD_FLOW_ID, ARROW_PIERCE_ID, BLUE_AURA_ID, RAGE_BURST_ID, type FxId } from './catalog';
import { BlueAuraEffect } from './BlueAuraEffect';
import { ArrowPierceEffect } from './ArrowPierceEffect';
import { BloodFlowEffect } from './BloodFlowEffect';
import { BloodSplashEffect } from './BloodSplashEffect';
import { IceShatterEffect } from './IceShatterEffect';
import { BurnAwayEffect } from './BurnAwayEffect';
import { FocusDetailEffect } from './FocusDetailEffect';
import { ParticleDissolveEffect } from './ParticleDissolveEffect';
import { SandSweepEffect } from './SandSweepEffect';

// 预览场景沿用舞台的自然日光配置，只把雾/底色压暗一档，保证粒子在天空上有对比度
const LIGHT = PALETTE_LIGHT.ink;
const TIME = TIME_LIGHT.day;
const SKY_COLOR = '#8f8d80';

interface Props {
  id: FxId;
  card: Card;
  strength?: number;
  paused?: boolean;
  cardSize?: number;
}

function SceneEffectPreview({ id, strength, paused }: { id: EffectId; strength: number; paused: boolean }) {
  const instances = useMemo<EffectInstance[]>(() => [
    { key: `preview-${id}`, effect: id, intensity: 1, strength },
  ], [id, strength]);

  return (
    <Canvas
      className="fx-scene-canvas"
      frameloop={paused ? 'demand' : 'always'}
      dpr={[1, 1.5]}
      camera={{ position: [0, 4.2, 10], fov: 46, near: 0.1, far: 100 }}
      gl={{ antialias: true, alpha: false }}
    >
      <color attach="background" args={[SKY_COLOR]} />
      <fog attach="fog" args={[LIGHT.fog, 18, 46]} />
      {/* 环境光负责没有死黑，半球光给天空/地面不同色温，主光与冷补光塑造体积 */}
      <ambientLight intensity={SCENE_AMBIENT * 1.4} color={LIGHT.fill} />
      <hemisphereLight args={[LIGHT.sky, LIGHT.ground, TIME.sky]} />
      <directionalLight position={TIME.sun} intensity={TIME.intensity} color={TIME.color} />
      <directionalLight position={[-TIME.sun[0], TIME.sun[1] * 0.6, -TIME.sun[2]]} intensity={TIME.fill} color={LIGHT.fill} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#6b6b66" roughness={1} />
      </mesh>
      {/* 灰色网格平面：给粒子特效一个可读的空间参照，细线随雾淡出 */}
      <gridHelper args={[60, 60, '#b9b6ac', '#4f4f4a']} position={[0, 0.01, 0]} />
      <EffectLayer instances={instances} />
    </Canvas>
  );
}

export function EffectPreview({ id, card, strength = 1, paused = false, cardSize = 85 }: Props) {
  // isSceneFx 收窄到 EffectId 后，SceneEffectPreview 的 prop 类型即可满足
  if (isSceneFx(id)) return <SceneEffectPreview id={id} strength={strength} paused={paused} />;
  if (id === BURN_AWAY_ID) return <BurnAwayEffect card={card} paused={paused} />;
  if (id === ICE_SHATTER_ID) return <IceShatterEffect card={card} paused={paused} cardSize={cardSize} />;
  if (id === BLOOD_SPLASH_ID) return <BloodSplashEffect card={card} paused={paused} />;
  if (id === BLOOD_FLOW_ID) return <BloodFlowEffect card={card} paused={paused} />;
  if (id === ARROW_PIERCE_ID) return <ArrowPierceEffect card={card} paused={paused} cardSize={cardSize} />;
  if (id === BLUE_AURA_ID) return <BlueAuraEffect card={card} paused={paused} />;
  if (id === RAGE_BURST_ID) return <BlueAuraEffect card={card} paused={paused} color="rage" />;
  if (id === PARTICLE_DISSOLVE_ID) return <ParticleDissolveEffect card={card} paused={paused} />;
  if (id === SAND_SWEEP_ID) return <SandSweepEffect card={card} paused={paused} cardSize={cardSize} />;
  if (isCardFx(id)) return <FocusDetailEffect card={card} />;
  return null;
}

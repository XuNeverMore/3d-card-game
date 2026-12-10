'use client';

import type { Card } from '../core/schema';
import { SimulatorStage } from '../simulator/SimulatorStage';
import { DEFAULT_SIM_STATE, type SimulatorState } from '../simulator/types';
import type { CardTransform } from '../simulator/CardTransformFields';
import { isCardFx, type FxId } from './catalog';
import type { FxParamValues } from './params';

const CARD_CAMERA = { ...DEFAULT_SIM_STATE.camera, py: 3.3, pz: 5.2, ty: 3 };

interface Props {
  id: FxId;
  card: Card;
  transform: CardTransform;
  strength: number;
  paused: boolean;
  replayKey: number;
  /** 卡牌特效的可调参数；预览页调整后实时生效 */
  params?: FxParamValues;
}

export function EffectPreview({ id, card, transform, strength, paused, replayKey, params }: Props) {
  const state: SimulatorState = { ...DEFAULT_SIM_STATE, playing: !paused };
  if (isCardFx(id)) {
    state.camera = CARD_CAMERA;
    state.cards = [{ id: 'preview-card', card, ...transform, selected: false, cardFx: id, cardFxParams: params }];
  } else {
    state.effects = [{ id: 'preview-effect', effect: id, visible: true, strength }];
  }
  return <SimulatorStage state={state} replayKey={replayKey} />;
}

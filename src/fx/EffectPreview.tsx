'use client';

import type { Card } from '../core/schema';
import { SimulatorStage } from '../simulator/SimulatorStage';
import { DEFAULT_SIM_STATE, type SimulatorState } from '../simulator/types';
import type { CardTransform } from '../simulator/CardTransformFields';
import { isCardFx, type FxId } from './catalog';

const CARD_CAMERA = { ...DEFAULT_SIM_STATE.camera, py: 3.3, pz: 5.2, ty: 3 };

interface Props {
  id: FxId;
  card: Card;
  transform: CardTransform;
  strength: number;
  paused: boolean;
  replayKey: number;
}

export function EffectPreview({ id, card, transform, strength, paused, replayKey }: Props) {
  const state: SimulatorState = { ...DEFAULT_SIM_STATE, playing: !paused };
  if (isCardFx(id)) {
    state.camera = CARD_CAMERA;
    state.cards = [{ id: 'preview-card', card, ...transform, selected: false, cardFx: id }];
  } else {
    state.effects = [{ id: 'preview-effect', effect: id, visible: true, strength }];
  }
  return <SimulatorStage state={state} replayKey={replayKey} />;
}

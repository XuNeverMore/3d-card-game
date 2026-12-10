import { expect, it } from 'vitest';
import { evaluate, normalizeAnimation } from '../src/simulator/animation';
import { palaceSave, palaceShots, PALACE_STAGE } from '../src/simulator/palacePresets';
import { validateSave } from '../src/simulator/saveContract';

it.each(palaceShots)('$title 可读档并按关键帧定位', shot => {
  const loaded = JSON.parse(JSON.stringify(palaceSave(shot)));
  expect(validateSave({state: loaded})).toEqual([]);
  loaded.animation = normalizeAnimation(loaded);
  expect(loaded.env.stageTexture).toBe(PALACE_STAGE);
  expect(evaluate(loaded, 0).camera).toEqual(loaded.camera);
  expect(evaluate(loaded, loaded.animation.duration / 2).camera).not.toEqual(loaded.camera);
  expect(evaluate(loaded, loaded.animation.duration).camera).toEqual({...shot.poses.at(-1)!.camera, orbit:false});
});

it('套用短镜头时保留已有非镜头动画及其时长', () => {
  const current = palaceSave(palaceShots[0]);
  const weather = { target:'env', property:'weather', keys:[{frame:340,value:'rain',curve:'hold' as const}] };
  current.animation!.tracks.push(weather);
  const next = palaceSave(palaceShots[2], current);
  expect(next.animation!.duration).toBe(360);
  expect(next.animation!.tracks).toContain(weather);
  expect(evaluate(next, 350).env.weather).toBe('rain');
});

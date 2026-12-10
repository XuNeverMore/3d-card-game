// @vitest-environment jsdom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AnimationTimeline } from '../src/simulator/AnimationTimeline';
import { useAnimationEditor } from '../src/simulator/useAnimationEditor';
import { useSimulator } from '../src/simulator/useSimulator';
import { clipVisibleAt, effectVisibleAt } from '../src/simulator/effectClips';
import { evaluate, normalizeAnimation } from '../src/simulator/animation';
import { DEFAULT_SIM_STATE, DEFAULT_SIM_TEXT, type SimEffect } from '../src/simulator/types';
import { validateSave } from '../src/simulator/saveContract';

afterEach(cleanup);
function Workspace() {
  const editor = useAnimationEditor(useSimulator());
  return createElement(AnimationTimeline, { editor, onRecord: () => {}, disabled: false });
}

it('片尾添加文字会扩展时间轴，起止时间可调并能独立删除', () => {
  render(createElement(Workspace));
  fireEvent.change(screen.getByLabelText('播放头'), {target:{value:300}});
  fireEvent.click(screen.getByRole('button', {name:'添加文字片段'}));
  expect(screen.getByRole('button',{name:'新文字 · 10–13 秒'})).toBeTruthy();
  fireEvent.blur(screen.getByLabelText('片段开始时间（秒）'), {target:{value:'9'}});
  fireEvent.blur(screen.getByLabelText('片段结束时间（秒）'), {target:{value:'11'}});
  expect(screen.getByRole('button',{name:'新文字 · 9–11 秒'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'删除片段'}));
  expect(screen.queryByRole('button',{name:'新文字 · 9–11 秒'})).toBeNull();
});

it('文字读档后按帧区间和可见性关键帧显示，旧文字仍可在片尾显示', () => {
  const scene = {...DEFAULT_SIM_STATE, texts:[
    {...DEFAULT_SIM_TEXT,id:'legacy'},
    {...DEFAULT_SIM_TEXT,id:'timed',clip:{startFrame:30,endFrame:90}},
  ]};
  const state = JSON.parse(JSON.stringify(scene));
  state.animation.duration = 60;
  state.animation = normalizeAnimation(state);
  expect(state.animation.duration).toBe(90);
  state.animation.tracks.push({target:'text:timed',property:'visible',keys:[
    {frame:40, value:false, curve:'hold'}, {frame:50, value:true, curve:'hold'},
  ]});
  expect(validateSave({state})).toEqual([]);
  const visible = (frame:number) => evaluate(state,frame).texts.filter(t => clipVisibleAt(t,frame)).map(t => t.id);
  for (const frame of [29,40,90]) expect(visible(frame)).toEqual(['legacy']);
  for (const frame of [30,50,89,30]) expect(visible(frame)).toEqual(['legacy','timed']);
  state.texts[1].clip.endFrame = 30;
  expect(validateSave({state})[0].path).toEqual(['state','texts',1,'clip','endFrame']);
  expect(() => normalizeAnimation(state)).toThrow('文字片段帧范围无效');
});

it('从播放头添加片段，拖动、裁剪、输入秒数并单独删除重叠片段', () => {
  render(createElement(Workspace));
  fireEvent.change(screen.getByLabelText('播放头'), { target: { value: 30 } });
  const add = () => fireEvent.change(screen.getByLabelText('添加特效片段'), { target: { value: 'rain' } });
  add();
  const clip = screen.getByRole('button', { name: '下雨 · 1–4 秒' });
  vi.spyOn(clip.parentElement!, 'getBoundingClientRect').mockReturnValue({ width: 300 } as DOMRect);
  clip.setPointerCapture = vi.fn();
  fireEvent.pointerDown(clip, { pointerId: 1, button: 0, clientX: 40 });
  fireEvent.pointerUp(clip, { pointerId: 1, clientX: 70 });
  expect(clip.getAttribute('aria-label')).toBe('下雨 · 2–5 秒');
  fireEvent.pointerDown(clip.querySelector('[data-handle=end]')!, { pointerId: 2, button: 0, clientX: 150 });
  fireEvent.pointerUp(clip, { pointerId: 2, clientX: 120 });
  expect(clip.getAttribute('aria-label')).toBe('下雨 · 2–4 秒');
  fireEvent.blur(screen.getByLabelText('片段开始时间（秒）'), { target: { value: '2.5' } });
  expect(clip.getAttribute('aria-label')).toBe('下雨 · 2.5–4 秒');
  add();
  fireEvent.click(screen.getByRole('button', { name: '删除片段' }));
  expect(screen.getAllByRole('button', { name: /^下雨 ·/ })).toEqual([clip]);
});

it('存档往返后按片段边界和可见性关键帧显示，旧特效覆盖片尾', () => {
  const effect: SimEffect = { id: 'rain', effect: 'rain', strength: 1, visible: true };
  const state = { ...DEFAULT_SIM_STATE, effects: [{ ...effect, clip: { startFrame: 30, endFrame: 60 } }, { ...effect, id: 'legacy' }] };
  const saved = JSON.parse(JSON.stringify(state));
  saved.animation = normalizeAnimation(saved);
  saved.animation.tracks.push({ target: 'effect:rain', property: 'visible', keys: [
    { frame: 40, value: false, curve: 'hold' }, { frame: 50, value: true, curve: 'hold' },
  ] });
  expect(validateSave({ state: saved })).toEqual([]);
  const at = (f: number) => evaluate(saved, f).effects.filter(e => effectVisibleAt(e, f)).map(e => e.id);
  for (const frame of [29, 40, 60, saved.animation.duration]) expect(at(frame)).toEqual(['legacy']);
  for (const frame of [30, 50, 59]) expect(at(frame)).toEqual(['rain', 'legacy']);
  saved.effects[0].clip.endFrame = 30;
  expect(validateSave({ state: saved })[0].path).toEqual(['state','effects',0,'clip','endFrame']);
  expect(() => normalizeAnimation(saved)).toThrow('特效片段帧范围无效');
});

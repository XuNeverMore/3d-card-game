import { describe, expect, it } from 'vitest';
import { changeKey, emptyAnimation, evaluate, normalizeAnimation, putKey, type Animation } from '../src/simulator/animation';
import { DEFAULT_SIM_STATE, DEFAULT_SIM_TEXT, type SimCard, type SimulatorState } from '../src/simulator/types';
import { simulatorReducer } from '../src/simulator/useSimulator';

const card = (id: string): SimCard => ({
  id, card: {id:'same-card',name:'曹操',kind:'person'}, x:0,y:3,z:0,rx:0,ry:0,rz:0,s:1,o:1,selected:false,
});
const state = (animation?: Animation): SimulatorState => ({
  ...DEFAULT_SIM_STATE, cards: [card('a'), card('b')], animation,
  texts: [{...DEFAULT_SIM_TEXT,id:'caption',text:'赤壁',x:50,y:50,size:12,color:'#000000'}],
});

describe('模拟器动画存档与求值', () => {
  it('独立保存实例与镜头轨道，倒拖和读档后的结果与正播一致', () => {
    let a=putKey(emptyAnimation(),'card:a','x',90,6,0);
    a=putKey(a,'camera','px',90,12,0);
    a=putKey(a,'text:caption','color',90,'#ffffff','#000000');
    a=putKey(a,'text:caption','visible',90,false,true);
    const scene=state({...a,excluded:['card:b'],aspect:'9:16'});
    const restored=simulatorReducer(state(),{type:'LOAD_STATE',state:JSON.parse(JSON.stringify(scene))});
    expect(restored.animation).toEqual(scene.animation);
    for(const frame of [0,45,90,150,45,0]) {
      expect(evaluate(restored,frame)).toEqual(evaluate(scene,frame));
    }
    expect(evaluate(restored,45).cards.map(c=>c.x)).toEqual([3,0]);
    expect(evaluate(restored,45).camera.px).toBe(6);
    expect(evaluate(restored,45).texts[0]).toMatchObject({color:'#808080',visible:true});
    expect(evaluate(restored,90).texts[0].visible).toBe(false);
    expect(evaluate(restored,150).cards[0].x).toBe(6);
    expect(scene.cards[0].x).toBe(0);
  });
  it('同帧更新，移动到已有点时合并，删除时保留其他轨道',()=>{
    let a=putKey(emptyAnimation(),'camera','fov',60,80,40);
    a=putKey(a,'camera','fov',60,90,40);
    a=putKey(a,'camera','fov',30,55,40);
    a=changeKey(a,a.tracks[0],30,{frame:60});
    expect(a.tracks[0].keys.map(k=>[k.frame,k.value])).toEqual([[0,40],[60,55]]);
    a=changeKey(a,a.tracks[0],0,{curve:'smooth'});
    expect(evaluate(state(a),15).camera.fov).toBeCloseTo(42.34375);
    a=changeKey(a,a.tracks[0],0,{curve:'hold'});
    expect(evaluate(state(a),59).camera.fov).toBe(40);
    a=changeKey(a,a.tracks[0],60,null);
    a=changeKey(a,a.tracks[0],0,null);
    expect(a.tracks).toEqual([]);
  });
  it('可清空字段允许 null 关键帧（卡牌特效速度/颜色），普通数值仍拒收',()=>{
    const save = (tracks: unknown[]) => ({ ...state(), animation: { ...emptyAnimation(), tracks } });
    // 卡片没设过 cardFxSpeed 时录制关键帧会写 null，表示「回到缺省」；读档不能因此失败
    const restored = normalizeAnimation(save([
      { target:'card:a', property:'cardFxSpeed', keys:[{frame:0,value:null,curve:'linear'},{frame:12,value:null,curve:'linear'}] },
      { target:'card:a', property:'cardFxColor', keys:[{frame:0,value:null,curve:'linear'}] },
    ]) as never);
    expect(restored.tracks.map(t=>t.property)).toEqual(['cardFxSpeed','cardFxColor']);
    expect(evaluate({ ...state(), animation: restored }, 6).cards[0].cardFxSpeed).toBeUndefined();
    // 不可清空的数值字段写 null 仍是脏数据
    expect(() => normalizeAnimation(save([
      { target:'card:a', property:'x', keys:[{frame:0,value:null,curve:'linear'}] },
    ]) as never)).toThrow('关键帧数据无效');
  });
  it('旧静态存档得到空时间轴，删除对象会清理对应的关键帧与录制选择',()=>{
    expect(normalizeAnimation(state())).toEqual(emptyAnimation());
    let a=putKey(emptyAnimation(),'card:a','x',30,2,0);
    a=putKey(a,'camera','fov',30,50,34);
    const next=simulatorReducer(state({...a,excluded:['card:a','card:b']}),{type:'REMOVE_FROM_STAGE',id:'a'});
    expect(next.animation?.tracks.map(t=>t.target)).toEqual(['camera']);
    expect(next.animation?.excluded).toEqual(['card:b']);
  });
});

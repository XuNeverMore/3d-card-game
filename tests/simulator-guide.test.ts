import { describe, expect, it } from 'vitest';
import { GET as getCatalog } from '../app/api/simulator/capabilities/route';
import { GET as getExample } from '../app/api/simulator/example/route';
import { GET as getSchema } from '../app/api/simulator/schema/route';
import { POST as validate } from '../app/api/simulator/validate/route';
import { fields, evaluate, normalizeAnimation } from '../src/simulator/animation';
import { exampleSave } from '../src/simulator/capabilities';
import { validateSave } from '../src/simulator/saveContract';
import { DEFAULT_SIM_STATE } from '../src/simulator/types';

const root = 'http://test.local/api/simulator/';
describe('时间轴 JSON 编写手册', () => {
  it('示例文件经校验、读档后可以按手册中的数值播放', async () => {
    const doc = await getExample(new Request(root+'example')).json();
    expect(doc.$schema).toBe(root+'schema');
    expect(validateSave(doc)).toEqual([]);
    const state = {...doc.state, animation:normalizeAnimation(doc.state)};
    const middle = evaluate(state,45);
    expect(middle.camera.px).toBe(2);
    expect(middle.cards[0].x).toBe(0);
    expect(middle.texts[0].opacity).toBe(1);
    expect(evaluate(state,60).env.timeOfDay).toBe('dusk');
    expect(validateSave({state:{env:DEFAULT_SIM_STATE.env}})).toEqual([]);
  });

  it('可查询所有实际属性，单位、枚举和 schema 反映存档格式', async () => {
    const result = await getCatalog(new Request(root+'capabilities')).json();
    for (const [kind,properties] of Object.entries(fields)) {
      expect(Object.keys(result.targets[kind].properties)).toEqual(Object.keys(properties));
    }
    const card = await getCatalog(new Request(root+'capabilities?target=card')).json();
    expect(card.properties.rx.unit).toBe('radians');
    expect(card.properties.cardFx.options['blue-aura']).toBeTruthy();
    expect(getCatalog(new Request(root+'capabilities?target=missing')).status).toBe(400);
    const schema = await getSchema(new Request(root+'schema')).json();
    expect(schema.$id).toBe(root+'schema');
    expect(schema.required).toContain('state');
    const branches = schema.properties.state.properties.animation.properties.tracks.items.anyOf;
    expect(branches.length).toBe(Object.values(fields).reduce((sum,properties)=>sum+Object.keys(properties).length,0));
  });

  it('旧舞台默认为 3D，同一条时间轴可切到 2D 并恢复 3D', () => {
    const doc = exampleSave();
    doc.state.animation!.tracks.push({target:'env',property:'renderMode',keys:[
      {frame:15,value:'2d',curve:'hold'}, {frame:45,value:'3d',curve:'hold'},
    ]});
    expect(validateSave(doc)).toEqual([]);
    const state = {...doc.state, animation:normalizeAnimation(doc.state)};
    expect([0,15,44,45].map(frame => evaluate(state,frame).env.renderMode)).toEqual(['3d','2d','2d','3d']);
  });

  it('补光从默认白色过渡到指定颜色，重新读档后仍按同一帧求值', () => {
    const doc = exampleSave();
    doc.state.env.cameraFillEnabled = true;
    expect(doc.state.env.cameraFillColor).toBe('#ffffff');
    doc.state.animation!.tracks.push({target:'env', property:'cameraFillColor', keys:[
      {frame:0,value:'#fff',curve:'linear'}, {frame:60,value:'#ff8800',curve:'hold'},
    ]});
    expect(validateSave(doc)).toEqual([]);
    const saved = JSON.parse(JSON.stringify(doc.state));
    saved.animation = normalizeAnimation(saved);
    expect(evaluate(saved,30).env).toMatchObject({cameraFillEnabled:true, cameraFillIntensity:1.5, cameraFillColor:'#ffc480'});
    expect(evaluate(saved,60).env.cameraFillColor).toBe('#ff8800');
  });

  it('返回具体的错误位置，检查属性值、重复帧和失效引用', async () => {
    const doc = exampleSave();
    const tracks = doc.state.animation!.tracks;
    tracks[0].keys[1] = {frame:0,value:'错',curve:'hold'};
    tracks[1].property = 'angle';
    tracks[2].target = 'text:unknown';
    doc.state.effects[0].target = 'missing';
    const response = await validate(new Request(root+'validate',{method:'POST',body:JSON.stringify(doc)}));
    expect(response.status).toBe(422);
    const {issues} = await response.json();
    expect(issues.map((issue:{path:unknown[]})=>issue.path.join('.'))).toEqual(expect.arrayContaining([
      'state.animation.tracks.0.keys.1.value','state.animation.tracks.0.keys.1.frame',
      'state.animation.tracks.1.property','state.animation.tracks.2.target','state.effects.0.target',
    ]));
    expect((await validate(new Request(root+'validate',{method:'POST',body:'{'}))).status).toBe(400);
  });
});

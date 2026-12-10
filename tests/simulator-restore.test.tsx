// @vitest-environment jsdom
import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Page from '../app/simulator/page';
import SavedPage from '../app/simulator/[id]/page';
import { DEFAULT_SIM_STATE, DEFAULT_SIM_TEXT, type SimulatorState } from '../src/simulator/types';
import { emptyAnimation, putKey } from '../src/simulator/animation';

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(), router: { push: vi.fn(), replace: vi.fn() },
  read: vi.fn(), write: vi.fn(), update: vi.fn(),
  listSaves: vi.fn(), listFolders: vi.fn(),
}));
vi.mock('next/navigation', () => ({useRouter: () => mocks.router, useSearchParams: () => mocks.params, useParams: () => ({id:'my-shot'})}));
vi.mock('../src/api', () => ({api:{
  getSimulatorSave: mocks.read, saveSimulatorSave: mocks.write,
  listSimulatorSaves: mocks.listSaves, listSimulatorSaveFolders: mocks.listFolders,
  updateSimulatorSave: mocks.update,
}}));
vi.mock('../src/simulator/SimulatorStage', () => ({
  SimulatorStage: ({state}:{state: SimulatorState}) => <output data-testid="stage">{state.env.stageTexture ?? state.env.terrain}</output>,
}));
vi.mock('../src/cards/stageArt', async importOriginal => ({
  ...await importOriginal<typeof import('../src/cards/stageArt')>(), stageThumb: () => '',
}));

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  mocks.params.delete('preset');
  vi.clearAllMocks();
});

it('直接打开或刷新宫殿预览，在重复初始化时仍只装入所选预设', () => {
  mocks.params.set('preset','palace-approach');
  sessionStorage.setItem('stagecraft.sim.load','unrelated-save');
  for (let i=0; i<2; i++) {
    const page = render(<StrictMode><Page/></StrictMode>);
    expect(screen.getByTestId('stage').textContent).toBe('set:palace-court');
    window.dispatchEvent(new Event('pagehide'));
    page.unmount();
  }
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.write).not.toHaveBeenCalled();
  expect(localStorage.getItem('stagecraft.sim.temp.v1')).toBeNull();
});

it('普通模拟器等自动存档返回再挂载画布', async () => {
  let finish!: (record: {state:SimulatorState}) => void;
  mocks.read.mockReturnValue(new Promise(resolve => {finish = resolve;}));
  render(<StrictMode><Page/></StrictMode>);
  expect(screen.queryByTestId('stage')).toBeNull();
  await act(async () => finish({state:{...DEFAULT_SIM_STATE,env:{...DEFAULT_SIM_STATE.env,terrain:'ridge'}}}));
  expect(screen.getByTestId('stage').textContent).toBe('ridge');
});

it('直接访问及刷新带 ID 的地址始终读同一存档，另存后使用服务端返回的 ID', async () => {
  sessionStorage.setItem('stagecraft.sim.load','other-shot');
  mocks.read.mockResolvedValue({title:'朝堂镜头',state:{...DEFAULT_SIM_STATE,env:{...DEFAULT_SIM_STATE.env,terrain:'city'}}});
  for (let i=0; i<2; i++) {
    const page = render(<SavedPage/>);
    expect((await screen.findByTestId('stage')).textContent).toBe('city');
    if (i===1) {
      mocks.write.mockResolvedValue({id:'new-shot'});
      fireEvent.click(screen.getByRole('button',{name:/保存到项目/}));
      await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith('/simulator/new-shot'));
    }
    page.unmount();
  }
  expect(mocks.read.mock.calls).toEqual([['my-shot'],['my-shot']]);
});

it('已删除存档显示错误并保留地址，避免加载或写入其他舞台', async () => {
  mocks.read.mockRejectedValue(new Error('404 missing'));
  render(<SavedPage/>);
  expect((await screen.findByRole('alert')).textContent).toContain('已删除');
  expect(screen.queryByTestId('stage')).toBeNull();
  expect(mocks.read.mock.calls).toEqual([['my-shot']]);
  expect(mocks.write).not.toHaveBeenCalled();
});

it('在非零帧修改文字和已有轨道的镜头，自动写回原存档并可重新播放', async () => {
  const animation = putKey(emptyAnimation(), 'camera', 'fov', 60, 90, 30);
  animation.tracks[0].keys[1].curve = 'hold';
  let state: SimulatorState = {...DEFAULT_SIM_STATE, animation,
    texts: [{...DEFAULT_SIM_TEXT, id:'caption', text:'原字幕'}]};
  mocks.read.mockImplementation(async () => ({title:'江岸', automatic:false, state}));
  mocks.write.mockImplementation(async record => { state = record.state; return record; });
  const seek = (frame: number) => fireEvent.change(screen.getByLabelText('播放头'), {target:{value:String(frame)}});
  const scene = () => within(screen.getByRole('complementary', {name:'场景与素材'}));
  const inspector = () => within(screen.getByRole('complementary', {name:'属性面板'}));
  const edit = (name:string, value:string) => fireEvent.change(inspector().getByLabelText(name), {target:{value}});
  const page = render(<SavedPage/>);
  await screen.findByTestId('stage');
  seek(30);
  fireEvent.click(scene().getByRole('button', {name:'原字幕'}));
  edit('内容', '江岸夜色');
  fireEvent.click(screen.getByLabelText('自动打点'));
  fireEvent.change(inspector().getByRole('slider', {name:'字号 (短边 %)滑动调整'}), {target:{value:'72'}});
  expect((inspector().getByRole('spinbutton', {name:'字号 (短边 %)'} ) as HTMLInputElement).value).toBe('72');
  fireEvent.click(screen.getByLabelText('自动打点'));
  fireEvent.click(scene().getByRole('button', {name:'镜头'}));
  edit('视场角 (°)', '45');
  seek(60);
  fireEvent.click(screen.getByTitle(/第 60 帧 ·/));
  fireEvent.change(within(screen.getByRole('region', {name:'动画时间轴'}))
    .getByRole('slider', {name:'视场角 (°)滑动调整'}), {target:{value:'80'}});
  await waitFor(() => expect(mocks.write).toHaveBeenCalled());
  expect(mocks.write.mock.calls.at(-1)?.[0]).toMatchObject({id:'my-shot', title:'江岸', automatic:false});
  expect(state.texts[0].text).toBe('江岸夜色');
  expect(state.animation?.tracks).toEqual([{target:'camera', property:'fov', keys:[
    {frame:0, value:30, curve:'linear'}, {frame:30, value:45, curve:'linear'}, {frame:60, value:80, curve:'hold'},
  ]}, {target:'text:caption', property:'size', keys:[
    {frame:0, value:DEFAULT_SIM_TEXT.size, curve:'linear'}, {frame:30, value:72, curve:'linear'},
  ]}]);
  page.unmount();
  render(<SavedPage/>);
  await screen.findByTestId('stage');
  expect(scene().getByRole('button', {name:'江岸夜色'})).toBeTruthy();
  seek(45);
  fireEvent.click(scene().getByRole('button', {name:'镜头'}));
  expect(Number((inspector().getByLabelText('视场角 (°)') as HTMLInputElement).value)).toBe(62.5);
});

it('自动保存尚未完成时刷新，优先恢复本存档的待同步修改', async () => {
  const original = {...DEFAULT_SIM_STATE, texts:[{...DEFAULT_SIM_TEXT, id:'caption', text:'第一稿'}]};
  mocks.read.mockResolvedValue({title:'草稿', state:original});
  let finish!: () => void;
  mocks.write.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; })).mockResolvedValue({});
  const page = render(<SavedPage/>);
  await screen.findByTestId('stage');
  const scene = within(screen.getByRole('complementary', {name:'场景与素材'}));
  fireEvent.click(scene.getByRole('button', {name:'第一稿'}));
  fireEvent.change(screen.getByLabelText('内容'), {target:{value:'第二稿'}});
  window.dispatchEvent(new Event('pagehide'));
  page.unmount();
  render(<SavedPage/>);
  await screen.findByTestId('stage');
  expect(within(screen.getByRole('complementary', {name:'场景与素材'})).getByRole('button', {name:'第二稿'})).toBeTruthy();
  expect(localStorage.getItem('stagecraft.sim.temp.v1')).toBeNull();
  await act(async () => finish());
  await waitFor(() => expect(mocks.write).toHaveBeenCalledTimes(2));
  expect(mocks.write.mock.calls[1][0]).toMatchObject({id:'my-shot',state:{texts:[{text:'第二稿'}]}});
});

it('宫殿预设的编辑可在本机恢复，预设与普通工作区各自保存', () => {
  mocks.params.set('preset','palace-approach');
  const page = render(<Page/>);
  const scene = () => within(screen.getByRole('complementary', {name:'场景与素材'}));
  fireEvent.click(scene().getByRole('button', {name:'添加文字'}));
  fireEvent.change(screen.getByLabelText('内容'), {target:{value:'庭院'}});
  page.unmount();
  render(<Page/>);
  expect(scene().getByRole('button', {name:'庭院'})).toBeTruthy();
  expect(mocks.write).not.toHaveBeenCalled();
  expect(localStorage.getItem('stagecraft.sim.temp.v1')).toBeNull();
});

it('顶部载入存档浮层选择存档后跳转，旧读档与下载按钮已移除', async () => {
  mocks.read.mockResolvedValue({title:'当前存档', state:DEFAULT_SIM_STATE});
  mocks.write.mockResolvedValue({});
  mocks.listSaves.mockResolvedValue([{
    id:'picked-shot', title:'目标存档', updatedAt:'2026-12-11T10:00:00.000Z',
    cardCount:2, automatic:false, folder:'王忠嗣',
  }]);
  mocks.listFolders.mockResolvedValue(['王忠嗣']);
  render(<SavedPage/>);
  await screen.findByTestId('stage');
  expect(screen.queryByRole('button', {name:'读档'})).toBeNull();
  expect(screen.queryByRole('button', {name:'下载存档'})).toBeNull();

  fireEvent.click(screen.getByRole('button', {name:'载入存档'}));
  const dialog = await screen.findByRole('dialog', {name:'载入存档'});
  expect(within(dialog).getByText('目标存档')).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', {name:'载入'}));
  await waitFor(() => expect(mocks.router.push).toHaveBeenCalledWith('/simulator/picked-shot'));
});

it('顶部显示存档名字，点开浮层看说明与时长等基本信息，说明可保存回存档', async () => {
  const animation = {...emptyAnimation(), duration: 240};
  mocks.read.mockResolvedValue({
    id:'my-shot', title:'朝堂镜头', description:'第一稿：只走中轴推进', automatic:false,
    folder:'王忠嗣', cardCount:0, createdAt:'2026-12-01T02:00:00.000Z', updatedAt:'2026-12-10T02:00:00.000Z',
    state:{...DEFAULT_SIM_STATE, animation},
  });
  mocks.update.mockResolvedValue({});
  render(<SavedPage/>);
  await screen.findByTestId('stage');

  // 预设选择与手册入口都已从模拟器顶栏移走
  expect(screen.queryByLabelText('宫殿运镜预设')).toBeNull();
  expect(screen.queryByRole('link', {name:/关键帧 JSON 手册/})).toBeNull();

  fireEvent.click(screen.getByRole('button', {name:/朝堂镜头/}));
  const dialog = await screen.findByRole('dialog', {name:'存档说明'});
  const note = () => within(dialog).getByLabelText('说明') as HTMLTextAreaElement;
  await waitFor(() => expect(note().disabled).toBe(false));
  expect(note().value).toBe('第一稿：只走中轴推进');
  expect(within(dialog).getByText(/8\.00 秒 · 240 帧/)).toBeTruthy();
  expect(within(dialog).getByText('王忠嗣')).toBeTruthy();

  fireEvent.change(note(), {target:{value:'第二稿：改成殿前横移'}});
  fireEvent.click(within(dialog).getByRole('button', {name:'保存说明'}));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('my-shot', {
    title:'朝堂镜头', description:'第二稿：改成殿前横移',
  }));
  await waitFor(() => expect(screen.queryByRole('dialog', {name:'存档说明'})).toBeNull());
});

it('预设预览的说明浮层只读，不写存档', async () => {
  mocks.params.set('preset','palace-approach');
  render(<Page/>);
  fireEvent.click(screen.getByRole('button', {name:/中轴推进/}));
  const dialog = await screen.findByRole('dialog', {name:'存档说明'});
  expect((within(dialog).getByLabelText('说明') as HTMLTextAreaElement).disabled).toBe(true);
  expect(within(dialog).queryByRole('button', {name:'保存说明'})).toBeNull();
  expect(mocks.update).not.toHaveBeenCalled();
});

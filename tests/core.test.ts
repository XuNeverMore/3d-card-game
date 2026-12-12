import { describe, expect, it, vi } from 'vitest';
import { parseProject, extractJson, normalizeId, clampDuration } from '../src/core/validate';
import { compileTimeline } from '../src/core/timeline';
import { focusPose } from '../src/three/cameraScript';
import { computeSlots } from '../src/core/layout';
import { buildEditList } from '../src/core/editlist';
import { sampleCamera, buildCameraKeys } from '../src/three/cameraScript';
import { localGenerate } from '../lib/local-generator.mjs';

const fixture = () => ({
  deck: {
    title: '测试牌组',
    cards: [
      { id: 'a', kind: 'person', name: '甲', summary: '甲的一句话', details: '甲的详细简介。' },
      { id: 'b', kind: 'person', name: '乙' },
      { id: 'c', kind: 'event', name: '丙' },
    ],
    stage: { layout: 'arc', camera: 'chronicle', weather: 'rain', terrain: 'river', timeOfDay: 'night', palette: 'ember' },
  },
  script: {
    title: '测试',
    beats: [
      { type: 'prologue', title: '开场', duration: 4 },
      { type: 'scene', weather: 'storm', duration: 2 },
      { type: 'card', cardId: 'a', pose: 'focus', detail: true, duration: 6, caption: '字幕一' },
      { type: 'card', cardId: 'b', pose: 'enter', duration: 4 },
      { type: 'effect', effect: 'fire', target: 'b', duration: 4 },
      { type: 'layout', preset: 'twin', duration: 2 },
      { type: 'caption', text: '旁白', duration: 3 },
      { type: 'outro', title: '结束', duration: 5 },
    ],
  },
});

describe('校验', () => {
  it('接受合法项目并补齐字段', () => {
    const res = parseProject(fixture());
    expect(res.ok).toBe(true);
    expect(res.project!.deck.cards.length).toBe(3);
    expect(res.project!.script.beats.every((b) => b.id)).toBe(true);
    expect(res.project!.deck.stage.layout).toBe('arc');
  });

  it('程序插画配置在载入项目后仍然保留（不会被校验剥掉）', () => {
    const data = fixture() as ReturnType<typeof fixture> & { deck: { stage: Record<string, unknown>; cards: Record<string, unknown>[] } };
    const ink = { series: 'ink-battlefield', variant: 'aftermath', palette: 'jade', customColor: '#7fb6a4', animated: true };
    data.deck.stage.aspect = '9:16';
    data.deck.stage.backdropInk = ink;
    data.deck.cards[0].frontInk = ink;
    data.deck.cards[1].backInk = ink;
    const res = parseProject(data);
    expect(res.ok).toBe(true);
    expect(res.project!.deck.stage.aspect).toBe('9:16');
    expect(res.project!.deck.stage.backdropInk).toEqual(ink);
    expect(res.project!.deck.cards[0].frontInk).toEqual(ink);
    expect(res.project!.deck.cards[1].backInk).toEqual(ink);
  });

  it('容忍 agent 的代码块包裹与冗余说明', () => {
    const text = `好的，这是结果：\n\`\`\`json\n${JSON.stringify(fixture())}\n\`\`\`\n希望满意。`;
    const json = extractJson(text);
    expect(json).toBeTruthy();
    const res = parseProject(json);
    expect(res.ok).toBe(true);
  });

  it('拒绝缺少剧本的项目', () => {
    const res = parseProject({ deck: { title: 'x', cards: [{ name: 'y' }] } });
    expect(res.ok).toBe(false);
    expect(res.issues.length).toBeGreaterThan(0);
  });

  it('把引用不存在的卡牌降级为字幕而不是崩溃', () => {
    const f = fixture();
    (f.script.beats[2] as { cardId: string }).cardId = 'ghost';
    const res = parseProject(f);
    expect(res.ok).toBe(true);
    const beat = res.project!.script.beats[2];
    expect(beat.type).toBe('caption');
  });

  it('时长被夹到 0.3~60 秒', () => {
    expect(clampDuration(0)).toBe(0.3);
    expect(clampDuration(999)).toBe(60);
    expect(clampDuration(Number.NaN)).toBe(3);
  });

  it('ID 规范化', () => {
    expect(normalizeId('  Cao Cao ', 'x')).toBe('cao-cao');
    expect(normalizeId('曹', 'fallback')).toBe('fallback');
  });
});

describe('布局', () => {
  it('各种布局都能给出与数量一致的槽位', () => {
    for (const layout of ['arc', 'line', 'circle', 'twin', 'scatter'] as const) {
      const slots = computeSlots(layout, 7, 1);
      expect(slots.length).toBe(7);
      for (const s of slots) {
        expect(Number.isFinite(s.x)).toBe(true);
        expect(Number.isFinite(s.z)).toBe(true);
      }
    }
  });

  it('scatter 是确定性的', () => {
    expect(computeSlots('scatter', 5)).toEqual(computeSlots('scatter', 5));
  });
});

describe('时间轴', () => {
  const res = parseProject(fixture());
  const project = res.project!;
  const tl = compileTimeline(project);

  it('总时长等于各幕之和', () => {
    expect(tl.duration).toBeCloseTo(4 + 2 + 6 + 4 + 4 + 2 + 3 + 5, 5);
    expect(tl.beats.length).toBe(8);
  });

  it('同一时刻的状态是纯函数（可复现）', () => {
    const a = tl.stateAt(7.3);
    const b = tl.stateAt(7.3);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('未登场的卡不出现，登场后出现', () => {
    const early = tl.stateAt(0.5);
    expect(early.cards.length).toBe(0);
    const mid = tl.stateAt(12);
    expect(mid.cards.length).toBeGreaterThan(0);
  });

  it('焦点幕会给出讲解卡与面板进度', () => {
    const st = tl.stateAt(7.5);
    expect(st.focus.cardId).toBe('a');
    expect(st.focus.progress).toBeGreaterThan(0.5);
    expect(st.focus.panel).toBeGreaterThan(0.3);
  });

  it('场景天气随时间轴切换', () => {
    expect(tl.stateAt(1).weather).toBe('rain');
    expect(tl.stateAt(5).weather).toBe('storm');
  });

  it('特效有淡入淡出包络', () => {
    const st = tl.stateAt(19);
    const fire = st.effects.find((e) => e.effect === 'fire');
    expect(fire).toBeTruthy();
    expect(fire!.strength).toBeGreaterThan(0);
  });

  it('每个时刻的机位都是有限数值', () => {
    for (let t = 0; t <= tl.duration; t += 0.7) {
      const c = tl.stateAt(t).camera;
      for (const v of Object.values(c)) expect(Number.isFinite(v)).toBe(true);
    }
  });
});

describe('机位', () => {
  it('关键帧按时间有序，采样连续', () => {
    const keys = buildCameraKeys({
      beats: [
        { beat: { id: '1', type: 'prologue', title: 't', duration: 4 }, start: 0, end: 4 },
        { beat: { id: '2', type: 'card', cardId: 'a', pose: 'focus', duration: 6 }, start: 4, end: 10 },
      ],
      layout: 'arc',
      countAt: (i) => i,
      spacing: 1,
      baseCamera: 'chronicle',
    });
    expect(keys.length).toBeGreaterThan(1);
    for (let i = 1; i < keys.length; i++) expect(keys[i].t).toBeGreaterThanOrEqual(keys[i - 1].t);
    const a = sampleCamera(keys, 3.9);
    const b = sampleCamera(keys, 4.6);
    expect(Math.abs(a.px - b.px)).toBeLessThan(4);
  });
});

describe('剪辑清单', () => {
  it('生成 SRT 与分镜表', () => {
    const project = parseProject(fixture()).project!;
    const list = buildEditList(project);
    expect(list.beats.length).toBe(8);
    expect(list.srt).toContain('-->');
    expect(list.text).toContain('分镜');
    expect(list.duration).toBeCloseTo(30, 3);
  });
});

describe('离线规则拆解器', () => {
  it('能从中文脚本里抽出人物卡与合法结构', () => {
    const script = '建安十三年，曹操率军南下。周瑜与黄盖在赤壁以火攻大破曹军。长江之上大雾弥漫，东南风起。';
    const payload = localGenerate(script);
    expect(payload.deck.cards.length).toBeGreaterThan(2);
    const names = payload.deck.cards.map((c: { name: string }) => c.name);
    expect(names).toContain('曹操');
    const res = parseProject(payload);
    expect(res.ok).toBe(true);
    expect(res.project!.script.beats.length).toBeGreaterThan(5);
    expect(res.project!.deck.cards.every((c) => c.details)).toBe(true);
  });

  it('空脚本也能产出可播的占位项目', () => {
    const res = parseProject(localGenerate(''));
    expect(res.ok).toBe(true);
  });
});

describe('回归：布局与关键帧（曾经踩过的坑）', () => {
  const project = parseProject(fixture()).project!;
  const tl = compileTimeline(project);

  it('布局位置真的写进了目标（曾经 targets() 忘记 set，全部塌到原点）', () => {
    const st = tl.stateAt(tl.duration - 0.5);
    const xs = new Set(st.cards.map((c) => c.x.toFixed(2)));
    const zs = new Set(st.cards.map((c) => c.z.toFixed(2)));
    expect(xs.size + zs.size).toBeGreaterThan(2);
    expect(st.cards.some((c) => Math.abs(c.x) > 0.5 || Math.abs(c.z) > 0.5)).toBe(true);
  });

  it('关键帧始终按时间有序（曾经乱序导致插值失效）', () => {
    for (let t = 0; t < tl.duration; t += 0.25) {
      const a = tl.stateAt(t);
      const b = tl.stateAt(t + 0.25);
      for (const card of a.cards) {
        const next = b.cards.find((c) => c.cardId === card.cardId);
        if (!next) continue;
        // 相邻 0.25 秒的位移不应该出现瞬移（> 6 米）
        expect(Math.hypot(next.x - card.x, next.z - card.z)).toBeLessThan(6);
      }
    }
  });

  it('讲解幕的机位是锁定的（8 秒里不应该漂移）', () => {
    const focusBeat = tl.beats.find((b) => b.beat.type === 'card' && (b.beat as { detail?: boolean }).detail)!;
    const a = tl.stateAt(focusBeat.start + 1.6).camera;
    const b = tl.stateAt(focusBeat.start + 5.6).camera;
    expect(Math.abs(a.px - b.px)).toBeLessThan(0.05);
    expect(Math.abs(a.py - b.py)).toBeLessThan(0.05);
  });

  it('自动取景能把整排卡装进画面（水平不越界）', () => {
    const cam = tl.stateAt(tl.duration - 0.4).camera;
    expect(Number.isFinite(cam.px) && Number.isFinite(cam.py) && Number.isFinite(cam.pz)).toBe(true);
    expect(cam.pz).toBeGreaterThan(2);
  });
});

describe('离线拆解器（无 agent 时的保底路径）', () => {
  it('从一段中文脚本里抽出足够多的卡，且不重复', async () => {
    const { localGenerate } = await import('../lib/local-generator.mjs');
    const out = localGenerate(
      '李白入长安。天宝元年，李白奉诏入京，供奉翰林。天宝三载，赐金放还。安史之乱中入永王李璘幕府，兵败流放夜郎。途中遇赦，作《早发白帝城》。',
      '李白',
    );
    const names = out.deck.cards.map((c: { name: string }) => c.name);
    expect(names.length).toBeGreaterThanOrEqual(5);
    expect(new Set(names).size).toBe(names.length);
    expect(names[0]).toBe('李白');
  });

  it('生成的分镜引用的卡全都存在，且能通过校验', async () => {
    const { localGenerate } = await import('../lib/local-generator.mjs');
    const out = localGenerate('郑和七下西洋。永乐三年，宝船从刘家港出发，抵达满剌加。宣德年后海禁。');
    const ids = new Set(out.deck.cards.map((c: { id: string }) => c.id));
    for (const b of out.script.beats) {
      if (b.cardId) expect(ids.has(b.cardId)).toBe(true);
    }
    const res = parseProject({ schemaVersion: 1, id: 'p-local', title: 't', deck: out.deck, script: out.script });
    expect(res.ok).toBe(true);
  });
});

describe('画幅（16:9 / 9:16 / 4:5 / 1:1）', () => {
  const base = () => parseProject(fixture()).project!;

  it('每种画幅下面板与卡牌都不互相顶到（讲解位竖直方向分离）', async () => {
    const land = focusPose(16 / 9);
    const port = focusPose(9 / 16);
    // 横屏：视线高于卡片，卡片在画面上方 → 面板可以放在右侧
    expect(land.ty).toBeLessThan(land.py);
    // 竖屏：目标点下移，卡片落在画面上半部，下半部留给文字
    expect(port.ty).toBeLessThan(port.py - 0.5);
    expect(port.pz).toBeGreaterThan(land.pz);
  });

  it('竖屏讲解位：卡牌在画面上半部、且比横屏更大', () => {
    const landscape = focusPose(16 / 9);
    const portrait = focusPose(9 / 16);
    expect(portrait.pz).toBeGreaterThan(landscape.pz); // 竖屏要退得更远
    expect(portrait.ty).toBeLessThan(portrait.py); // 视线朝下，卡片落在上方
  });

  it('四种画幅都能编译出有限、稳定的机位', () => {
    for (const aspect of ['16:9', '9:16', '4:5', '1:1'] as const) {
      const project = base();
      project.deck.stage.aspect = aspect;
      const tl = compileTimeline(project);
      for (let k = 0; k <= 12; k++) {
        const st = tl.stateAt((tl.duration * k) / 12);
        expect(st.aspect).toBeGreaterThan(0);
        for (const v of [st.camera.px, st.camera.py, st.camera.pz, st.camera.tx, st.camera.ty, st.camera.tz]) {
          expect(Number.isFinite(v)).toBe(true);
        }
        expect(st.camera.pz).toBeGreaterThan(1);
      }
    }
  });

  it('竖屏排布更紧凑（避免镜头被推到大老远）', async () => {
    const { samples } = await import('../lib/samples.mjs');
    const spread = (aspect: string) => {
      const proj = parseProject(structuredClone(samples[0].project)).project!;
      proj.deck.stage.aspect = aspect as never;
      const tl = compileTimeline(proj);
      const st = tl.stateAt(tl.duration - 6);
      const xs = st.cards.filter((c) => c.o > 0.5).map((c) => c.x);
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(spread('9:16')).toBeLessThan(spread('16:9'));
  });
});

describe('录制合成器（字幕 / 标题卡要真的进画面）', () => {
  it('合成画布的像素包含文字（不是纯 3D 画面）', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { FrameCompositor } = await import('../src/ui/compositor');
    // Node 里给 compositor 一个最小的 document 替身
    const doc = globalThis as unknown as { document?: unknown };
    const prev = doc.document;
    doc.document = { createElement: () => createCanvas(2, 2) };
    try {
      const src = createCanvas(640, 360);
      const g = src.getContext('2d');
      g.fillStyle = '#101010';
      g.fillRect(0, 0, 640, 360);

      const comp = new FrameCompositor(src as unknown as HTMLCanvasElement, {
        captions: true, aspect: 16 / 9, letterbox: false,
      });
      const project = parseProject(fixture()).project!;
      const tl = compileTimeline(project);
      const st = tl.stateAt(6.5); // 讲解幕，面板应该是亮的
      const card = project.deck.cards.find((c) => c.id === 'a') ?? null;
      comp.draw(st, card);

      const out = comp.canvas as unknown as ReturnType<typeof createCanvas>;
      const data = out.getContext('2d').getImageData(0, 0, out.width, out.height).data;
      let bright = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 150 && data[i + 1] > 140) bright++;
      }
      expect(bright).toBeGreaterThan(100); // 有文字像素，而不是一片黑
    } finally {
      doc.document = prev;
    }
  });
});

describe('程序插画主题', () => {
  it('水墨远山随舞台时间流动，回到同一帧可以复现画面', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { paintStage, presetById } = await import('../src/cards/stageArt');
    const preset = presetById('ink-wash')!;
    expect(preset.animated).toBe(true);
    const canvas = createCanvas(320, 180);
    const ctx = canvas.getContext('2d');
    const render = (seconds: number) => {
      paintStage(ctx as unknown as CanvasRenderingContext2D, preset, canvas.width, canvas.height, seconds);
      return Buffer.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
    };
    const first = render(0);
    const later = render(4);
    expect(later.equals(first)).toBe(false);
    expect(render(4).equals(later)).toBe(true);
    expect(render(0).equals(first)).toBe(true);
  });

  it('主题列表：水墨山水只留原版，另有战后战场', async () => {
    const { INK_SERIES } = await import('../src/cards/inkArt');
    const { STAGE_PRESETS } = await import('../src/cards/stageArt');
    const expected = new Set(['ink-wash', 'ink-battlefield', ...STAGE_PRESETS.map(preset => preset.series)]);
    expect(INK_SERIES.map(s => s.id).sort()).toEqual([...expected].sort());
    expect(INK_SERIES[0].variants.map((v) => v.id)).toEqual(['distant']);
    const battle = INK_SERIES[1].variants[0];
    expect(battle.id).toBe('aftermath');
  });

  it('战后战场能画出残阳、焦土与道具（不是纯色块）', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { drawInkArt } = await import('../src/cards/inkArt');
    const w = 480, h = 720;
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    drawInkArt(ctx, { series: 'ink-battlefield', variant: 'aftermath', palette: 'ember', animated: false }, { w, h, frame: 'card' });
    const px = (x: number, y: number) => Array.from(ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data);
    const sky = px(w * 0.5, h * 0.12);
    const sun = px(w * 0.32, h * 0.48);
    const ground = px(w * 0.5, h * 0.9);
    expect(sun[0] - sun[1]).toBeGreaterThan(sky[0] - sky[1] + 40); // 朱砂日轮与纸色有明显色差
    expect(ground[0] + ground[1] + ground[2]).toBeLessThan(sun[0] + sun[1] + sun[2]); // 焦土比残阳暗
    const row = ctx.getImageData(0, Math.round(h * 0.72), w, 1).data;
    const lums: number[] = [];
    for (let i = 0; i < row.length; i += 4) lums.push(row[i]);
    expect(Math.max(...lums) - Math.min(...lums)).toBeGreaterThan(30); // 戟杆与墨岸有明暗层次
  });

  it('大漠流沙是固定配色：换 palette 或自定义主色都不改画面', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { drawInkArt } = await import('../src/cards/inkArt');
    const render = (cfg: { series: string; variant: string; palette: string; animated?: boolean; customColor?: string }) => {
      const canvas = createCanvas(240, 135);
      const ctx = canvas.getContext('2d');
      drawInkArt(ctx, cfg as never, { w: 240, h: 135, phase: 1.2, frame: 'scene' });
      return Buffer.from(ctx.getImageData(0, 0, 240, 135).data);
    };
    const base = render({ series: 'desert-dunes', variant: 'default', palette: 'gold', animated: true });
    // 沙漠自带固定配色：换配色 / 自定义主色都不能改变它
    expect(render({ series: 'desert-dunes', variant: 'default', palette: 'ink', animated: true }).equals(base)).toBe(true);
    expect(render({ series: 'desert-dunes', variant: 'default', palette: 'ember', customColor: '#2f6d8a', animated: true }).equals(base)).toBe(true);
    // 对照：水墨远山仍然跟随配色
    const wash = (palette: string) => render({ series: 'ink-wash', variant: 'distant', palette, animated: true });
    expect(wash('ink').equals(wash('ember'))).toBe(false);
  });

  it('舞台贴图尺寸跟着画幅走，不会被 three 拉满视口时拉伸', async () => {
    const { stageCanvasSize } = await import('../src/cards/stageArt');
    const ratios: Record<string, number> = { '16:9': 16 / 9, '9:16': 9 / 16, '4:3': 4 / 3, '3:4': 3 / 4 };
    for (const [label, ratio] of Object.entries(ratios)) {
      const { width, height } = stageCanvasSize(ratio);
      expect(width / height, label).toBeCloseTo(ratio, 2);
      expect(Math.max(width, height), label).toBe(1280);
    }
    // 缺省/非法比例回落到 16:9
    expect(stageCanvasSize()).toEqual({ width: 1280, height: 720 });
    expect(stageCanvasSize(Number.NaN)).toEqual({ width: 1280, height: 720 });
  });

  it('大漠流沙在竖版里抬高地平线：落日在画面中上部，前景是沙不是空天', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { drawInkArt } = await import('../src/cards/inkArt');
    /** 天空越接近地平线越亮，取整行平均亮度的峰值位置当「地平线」 */
    const horizonAt = (w: number, h: number) => {
      const canvas = createCanvas(w, h);
      const ctx = canvas.getContext('2d');
      drawInkArt(ctx, { series: 'desert-dunes', variant: 'default', palette: 'gold' },
        { w, h, phase: 0.8, frame: 'scene' });
      const data = ctx.getImageData(0, 0, w, h).data;
      let best = -1, bestY = 0;
      for (let y = 0; y < h; y++) {
        let sum = 0;
        for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; sum += data[i] + data[i + 1] + data[i + 2]; }
        if (sum > best) { best = sum; bestY = y; }
      }
      return bestY / h;
    };
    expect(horizonAt(320, 180)).toBeGreaterThan(0.52);   // 16:9 地平线在 0.6h
    expect(horizonAt(320, 240)).toBeGreaterThan(0.52);   // 4:3 同样留在 0.6h
    expect(horizonAt(240, 320)).toBeLessThan(0.5);       // 3:4 收到 0.5h 左右
    expect(horizonAt(180, 320)).toBeLessThan(0.47);      // 9:16 收到 0.45h
  });
});

describe('卡面绘制（图为主体 / 边框盖在上面 / 简介收进 ⓘ）', () => {
  it('卡面比例是 2:3，预览接口与 3D 卡牌几何一致', async () => {
    const { CARD_ASPECT } = await import('../src/core/cardMetrics');
    const { CARD_RATIO, TEX_W, TEX_H, cardSize } = await import('../src/cards/cardArt');
    expect(CARD_RATIO).toBeCloseTo(CARD_ASPECT, 5);
    expect(cardSize(TEX_W).h).toBe(TEX_H);
    const { CARD_W, CARD_H, CARD_RATIO: LAYOUT_RATIO } = await import('../src/core/layout');
    expect(CARD_W / CARD_H).toBeCloseTo(CARD_RATIO, 5);
    expect(LAYOUT_RATIO).toBeCloseTo(CARD_RATIO, 5);
  });

  it('边框只占最外圈：卡面中段必须是图片，不是被边框糊住', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { drawCard, cardSize } = await import('../src/cards/cardArt');
    const { w, h } = cardSize(512);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    drawCard(ctx, { id: 't', name: '测试卡', kind: 'person', era: '东汉' }, { width: w });

    const px = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);
    const mid = px(Math.round(w * 0.5), Math.round(h * 0.45));
    const top = px(Math.round(w * 0.5), Math.round(h * 0.06));
    // 中段与上沿中段都应是主视觉画面（顶部角标/压暗已移除），不是被边框糊住
    expect(mid[0]).toBeGreaterThan(80);
    expect(top[0]).toBeGreaterThan(80);
    // 边框带本身是不透明的深色
    const edge = px(2, Math.round(h * 0.5));
    expect(edge[3]).toBe(255);
    expect(edge[0]).toBeLessThan(120);
  });

  it('没有立绘时会画出程序化主视觉（不是一块纯渐变）', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { drawCard, cardSize } = await import('../src/cards/cardArt');
    const { w, h } = cardSize(384);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    drawCard(ctx, { id: 'ink', name: '水墨', kind: 'place' }, { width: w });
    const row = ctx.getImageData(0, Math.round(h * 0.52), w, 1).data;
    const lums: number[] = [];
    for (let i = 0; i < row.length; i += 4) lums.push(row[i]);
    const spread = Math.max(...lums) - Math.min(...lums);
    expect(spread).toBeGreaterThan(20); // 有山脊/天空的层次
  });

  it('简介与 ⓘ 图标都不再画在卡面上', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { drawCard, cardSize } = await import('../src/cards/cardArt');
    const { w, h } = cardSize(512);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    const details = '这是一段很长很长的详细简介，本来会铺满卡面下半部，现在应该完全看不到。'.repeat(4);
    drawCard(ctx, { id: 'd', name: '简介', kind: 'concept', summary: '一句话', details }, { width: w });

    // 原 ⓘ 位置不再有明亮的金属圆盘（右下角只剩暗底/名牌）
    const icon = Array.from(ctx.getImageData(Math.round(w * 0.86 + w * 0.035), Math.round(h * 0.9025), 1, 1).data);
    expect(icon[0]).toBeLessThan(170);
    // 卡面中部（原描述文字区）应该留给图片
    const mid = Array.from(ctx.getImageData(Math.round(w * 0.5), Math.round(h * 0.62), 1, 1).data);
    expect(mid[3]).toBe(255);
  });

  it('姓名是右上角竖排朱砂印章，底部不再有名牌', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { drawCard, cardSize } = await import('../src/cards/cardArt');
    const { w, h } = cardSize(512);
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext('2d');
    drawCard(
      ctx,
      { id: 'seal', name: '曹操', kind: 'person', subtitle: '不该被画出来', era: '东汉', details: '简介也不该被画出来' },
      { width: w },
    );

    // 在一个区域里找最偏红的像素：印章框是朱砂色，画面底色不是
    const redScore = (x: number, y: number, rw: number, rh: number) => {
      const data = ctx.getImageData(x, y, rw, rh).data;
      let best = 0;
      for (let i = 0; i < data.length; i += 4) best = Math.max(best, data[i] - data[i + 1]);
      return best;
    };
    expect(redScore(Math.round(w * 0.84), Math.round(w * 0.03), Math.round(w * 0.14), Math.round(h * 0.2))).toBeGreaterThan(80);
    expect(redScore(Math.round(w * 0.1), Math.round(h * 0.82), Math.round(w * 0.8), Math.round(h * 0.16))).toBeLessThan(50);
  });

  it('印章位置与内边距随样式配置变化', async () => {
    const { createCanvas } = await import('@napi-rs/canvas');
    const { drawCard, cardSize } = await import('../src/cards/cardArt');
    const { w, h } = cardSize(512);
    const card = { id: 'seal-pos', name: '曹操', kind: 'person' };

    const sealBox = (style?: Record<string, number>) => {
      const canvas = createCanvas(w, h);
      const ctx = canvas.getContext('2d');
      drawCard(ctx, card, { width: w, style });
      const x0 = Math.round(w * 0.6);
      const y1 = Math.round(h * 0.4);
      const data = ctx.getImageData(x0, 0, w - x0, y1).data;
      let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] - data[i + 1] > 60 && data[i] > 120) {
          const p = i / 4;
          const x = x0 + (p % (w - x0));
          const y = Math.floor(p / (w - x0));
          minX = Math.min(minX, x); maxX = Math.max(maxX, x);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        }
      }
      return { minX, minY, maxX, maxY };
    };

    const def = sealBox();
    const moved = sealBox({ nameSealInsetX: 0.1, nameSealInsetY: 0.08 });
    // 留白变大 → 印章往左、往下
    expect(moved.maxX).toBeLessThan(def.maxX - w * 0.06);
    expect(moved.minY).toBeGreaterThan(def.minY + w * 0.05);
    // 上下内边距变大 → 印章框更高
    const taller = sealBox({ nameSealPadY: 0.03 });
    expect(taller.maxY - taller.minY).toBeGreaterThan(def.maxY - def.minY);
    // 左右内边距变大 → 印章框变宽（向左扩），不再把印文缩小
    const wider = sealBox({ nameSealPadX: 0.03 });
    expect(wider.minX).toBeLessThan(def.minX);

    // 直接断言布局：内边距只影响留白，字号与字距只由印文样式决定
    const { nameSealLayout } = await import('../src/cards/cardArt');
    const { DEFAULT_NAME_SEAL_TEXT } = await import('../src/core/schema');
    const base = nameSealLayout(w, h, {}, '曹操', false);
    const padded = nameSealLayout(w, h, { nameSealPadX: 0.03, nameSealPadY: 0.03 }, '曹操', false);
    expect(padded.font).toBe(base.font);
    expect(padded.spacing).toBe(base.spacing);
    expect(padded.w).toBeGreaterThan(base.w);
    expect(padded.h).toBeGreaterThan(base.h);
    const scaled = nameSealLayout(w, h, {
      nameSealText: { ...DEFAULT_NAME_SEAL_TEXT, size: 12, letterSpacing: 2 },
    }, '曹操', false);
    expect(scaled.font).toBeGreaterThan(base.font);
    expect(scaled.spacing).toBeGreaterThan(base.spacing);
  });
});

describe('ⓘ 运镜（卡牌飞到屏幕左半边，右侧放简介）', () => {
  it('讲解位把卡心固定在左半边，卡片不越过中线', async () => {
    const { focusPose, FOCUS_CARD } = await import('../src/three/cameraScript');
    const THREE = await import('three');
    const { CARD_W, CARD_H } = await import('../src/core/layout');
    for (const aspect of [16 / 9, 4 / 3]) {
      const p = focusPose(aspect);
      const cam = new THREE.PerspectiveCamera(p.fov, aspect, 0.1, 400);
      cam.position.set(p.px, p.py, p.pz);
      cam.lookAt(p.tx, p.ty, p.tz);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      const center = new THREE.Vector3(FOCUS_CARD.x, FOCUS_CARD.y, FOCUS_CARD.z).project(cam);
      const right = new THREE.Vector3(FOCUS_CARD.x + (CARD_W * FOCUS_CARD.s) / 2, FOCUS_CARD.y, FOCUS_CARD.z).project(cam);
      expect(center.x).toBeLessThan(-0.2); // 明显偏左
      expect(right.x).toBeLessThan(0.2); // 右半屏留给文字
      const top = new THREE.Vector3(FOCUS_CARD.x, FOCUS_CARD.y + (CARD_H * FOCUS_CARD.s) / 2, FOCUS_CARD.z).project(cam);
      const bottom = new THREE.Vector3(FOCUS_CARD.x, FOCUS_CARD.y - (CARD_H * FOCUS_CARD.s) / 2, FOCUS_CARD.z).project(cam);
      expect(Math.abs(top.y)).toBeLessThan(1);
      expect(Math.abs(bottom.y)).toBeLessThan(1);
    }
  });

  it('竖屏时卡片在上半部居中，简介落到下方', async () => {
    const { focusPose, focusLayout } = await import('../src/three/cameraScript');
    const layout = focusLayout(9 / 16);
    expect(layout.ndcY).toBeGreaterThan(0);
    expect(layout.ndcX).toBe(0);
    const p = focusPose(9 / 16);
    expect(p.pz).toBeGreaterThan(focusPose(16 / 9).pz);
  });
});

describe('首页草稿清理', () => {
  it('deleteLocalDraft 只清掉指定项目的本机草稿', async () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
      key: (i: number) => [...mem.keys()][i] ?? null,
      get length() { return mem.size; },
    });
    const { projectStorageKey, deleteLocalDraft, listLocalDrafts } = await import('../src/store');
    localStorage.setItem(projectStorageKey('a'), JSON.stringify({ id: 'a', updatedAt: '2026-01-01' }));
    localStorage.setItem(projectStorageKey('b'), JSON.stringify({ id: 'b', updatedAt: '2026-01-02' }));
    expect(listLocalDrafts().map((d) => d.id)).toEqual(['b', 'a']);

    deleteLocalDraft('a');
    expect(localStorage.getItem(projectStorageKey('a'))).toBeNull();
    expect(listLocalDrafts().map((d) => d.id)).toEqual(['b']);
    vi.unstubAllGlobals();
  });
});

describe('牌库作为卡牌数据的唯一真相来源', () => {
  it('resolveCardArt 同 id 时以牌库为准，项目卡只补牌库缺项', async () => {
    const { api } = await import('../src/api');
    const spy = vi.spyOn(api, 'listDecks').mockResolvedValue([
      {
        id: 'deck-1', title: '牌组', cards: [
          {
            id: 'caocao', kind: 'person', name: '牌库曹操', subtitle: '牌库副标题',
            summary: '牌库一句话', details: '牌库详细简介',
            styleId: 'style-library', portrait: '/lib.png', video: '/lib.mp4',
          },
          { id: 'plain', kind: 'person', name: '无样式卡' },
        ],
      },
    ] as never);
    // 卡面只从卡面样式渲染：没有 styleId 的卡落到默认样式「通用」
    const styleSpy = vi.spyOn(api, 'listStyles').mockResolvedValue([
      { id: 'style-generic', name: '通用' },
      { id: 'style-ink', name: '玄黑漆' },
    ] as never);
    const { loadDeckStyles, resolveStyleId, resolveCardArt, getDefaultStyleId } = await import('../src/three/cardTexture');
    await loadDeckStyles();
    expect(getDefaultStyleId()).toBe('style-generic');
    expect(resolveStyleId({ id: 'caocao' })).toBe('style-library');
    expect(resolveStyleId({ id: 'caocao', styleId: 'style-own' })).toBe('style-library');
    expect(resolveStyleId({ id: 'plain' })).toBe('style-generic');
    expect(resolveStyleId({ id: 'missing' })).toBe('style-generic');

    const projectCard = {
      id: 'caocao', kind: 'person', name: '项目曹操', summary: '项目简介', portrait: '/own.png',
      caption: '项目独有铭文',
    } as never;
    const merged = resolveCardArt(projectCard);
    expect(merged.name).toBe('牌库曹操');
    expect(merged.summary).toBe('牌库一句话');
    expect(merged.details).toBe('牌库详细简介');
    expect(merged.portrait).toBe('/lib.png');
    expect(merged.video).toBe('/lib.mp4');
    expect(merged.styleId).toBe('style-library');
    // 牌库没有的字段仍由项目卡兜底
    expect(merged.caption).toBe('项目独有铭文');

    const plain = resolveCardArt({ id: 'plain', kind: 'person', name: '项目兜底', summary: '项目简介' } as never);
    expect(plain.summary).toBe('项目简介');
    expect(resolveCardArt({ id: 'missing', kind: 'person', name: '未知' } as never).portrait).toBeUndefined();
    spy.mockRestore();
    styleSpy.mockRestore();
  });
});

describe('卡面只从卡面样式渲染', () => {
  it('默认样式取「通用」，没有「通用」时取第一条', async () => {
    const { pickDefaultCardStyleId } = await import('../src/core/schema');
    expect(pickDefaultCardStyleId([{ id: 'b', name: '玄黑漆' }, { id: 'a', name: '通用' }])).toBe('a');
    expect(pickDefaultCardStyleId([{ id: 'b', name: '玄黑漆' }])).toBe('b');
    expect(pickDefaultCardStyleId([])).toBeUndefined();
    expect(pickDefaultCardStyleId(null)).toBeUndefined();
  });
});

describe('卡牌介绍短展示', () => {
  it('briefIntro 只取前几句且保留完整句尾', async () => {
    const { briefIntro } = await import('../src/core/cardText');
    const text = '第一句。第二句！第三句？第四句。';
    expect(briefIntro(text)).toBe('第一句。第二句！');
    expect(briefIntro(text, 1)).toBe('第一句。');
    const long = briefIntro('无标点但很长的文字'.repeat(10), 2, 10);
    expect([...long].length).toBe(11);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('回归：讲解镜头不提前回位', () => {
  it('曹操这一幕的聚焦机位持续到下一张出牌幕之前', async () => {
    const { samples } = await import('../lib/samples.mjs');
    const { compileTimeline } = await import('../src/core/timeline.ts');
    const { focusPose } = await import('../src/three/cameraScript.ts');
    const project = samples.find((s) => s.id === 'chibi')!.project as never;
    const tl = compileTimeline(project);
    const fp = focusPose(16 / 9);
    const dist = (t: number) => {
      const c = tl.stateAt(t).camera;
      return Math.hypot(c.px - fp.px, c.py - fp.py, c.pz - fp.pz);
    };
    expect(dist(9.5)).toBeLessThan(0.05);
    expect(dist(20)).toBeLessThan(0.05);
    expect(dist(25.3)).toBeLessThan(0.05);
  });
});

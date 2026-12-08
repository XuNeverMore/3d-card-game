import { useCallback, useEffect, useRef, useState } from 'react';
import { useStudio } from '../store';
import { play, pause, seek, transport } from '../player';
import { toast } from './toast';
import { ASPECT_META } from '../core/schema';
import { downloadBlob } from './LibraryModal';
import { buildEditList } from '../core/editlist';
import { FrameCompositor } from './compositor';
import { transport as clock } from '../player';
import { recordVoiceover } from '../voiceover';

interface Props { onClose: () => void }

type Tab = 'video' | 'handoff' | 'json';

export function ExportModal({ onClose }: Props) {
  const project = useStudio((s) => s.project);
  const ui = useStudio((s) => s.ui);
  const setUi = useStudio((s) => s.setUi);
  const [tab, setTab] = useState<Tab>('video');
  const aspect = useStudio((s) => s.project?.deck.stage.aspect ?? '16:9');
  const [fps, setFps] = useState(30);
  const [bitrate, setBitrate] = useState(14);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const restore = useRef<{ ui: typeof ui; mode: 'compose' | 'present' } | null>(null);
  const rafRef = useRef<number>(0);
  const pending = useRef(false);
  const timerRef = useRef<number>(0);

  const startRecording = useCallback(async () => {
    const canvas = document.querySelector('.canvas-wrap canvas') as HTMLCanvasElement | null;
    if (!canvas) { toast('画布尚未就绪', 'error'); return; }
    const s = useStudio.getState();
    if (!s.timeline || pending.current) return;
    pending.current = true;
    let audioTrack: MediaStreamTrack | undefined;
    try {
      audioTrack = await recordVoiceover(s.timeline);
    } catch {
      pending.current = false;
      toast('配音加载失败，无法开始录制', 'error');
      return;
    }

    // 记下当前界面状态，录完还原
    restore.current = { ui: { ...s.ui }, mode: s.mode };
    seek(0);
    pause();

    // 倒计时（此时还没进录制态，弹窗仍在，用户能看到 3-2-1）
    for (let i = 3; i > 0; i--) {
      if (!pending.current) {
        audioTrack?.stop();
        return;
      }
      setCountdown(i);
      await new Promise((r) => setTimeout(r, 700));
    }
    if (!pending.current || useStudio.getState().timeline !== s.timeline) {
      audioTrack?.stop();
      pending.current = false;
      setCountdown(null);
      return;
    }
    setCountdown(null);

    // 倒计时结束才切到纯净画面：尊重"烧录字幕"开关，其余 UI 全部隐藏
    setUi({ inspector: false, timeline: false });
    useStudio.getState().setMode('present');
    s.setRecording(true);
    seek(0);

    // 3D 画布只包含场景；字幕 / 标题卡 / 讲解面板是 DOM 叠层，抓不到。
    // 所以先合成到一张 2D 画布再抓流（预览与成片一致）。
    const aspectId = useStudio.getState().project?.deck.stage.aspect ?? '16:9';
    const stageAspect = ASPECT_META[aspectId].ratio;
    const compositor = new FrameCompositor(canvas, {
      captions: useStudio.getState().ui.captions,
      aspect: stageAspect,
      letterbox: useStudio.getState().ui.letterbox,
    });
    const paint = () => {
      const studio = useStudio.getState();
      const st = studio.timeline?.stateAt(clock.time) ?? null;
      const cardId = st?.focus.cardId ?? null;
      const card = cardId ? studio.project?.deck.cards.find((c) => c.id === cardId) ?? null : null;
      compositor.draw(st, card);
      rafRef.current = requestAnimationFrame(paint);
    };
    rafRef.current = requestAnimationFrame(paint);

    const stream = compositor.canvas.captureStream(fps);
    if (audioTrack) stream.addTrack(audioTrack);
    const formats = audioTrack
      ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
      : ['video/mp4;codecs=avc1.42E01E', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    const mime = formats.find((m) => MediaRecorder.isTypeSupported(m));
    const cleanup = () => {
      pending.current = false;
      window.clearInterval(timerRef.current);
      cancelAnimationFrame(rafRef.current);
      stream.getTracks().forEach((track) => track.stop());
      pause();
      useStudio.getState().setRecording(false);
      setRecording(false);
      if (restore.current) {
        setUi(restore.current.ui);
        useStudio.getState().setMode(restore.current.mode);
      }
    };
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate * 1_000_000 });
    } catch {
      cleanup();
      toast('当前浏览器无法录制此项目', 'error');
      return;
    }
    chunks.current = [];
    rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.current.push(e.data); };
    rec.onstop = () => {
      const blob = new Blob(chunks.current, { type: rec.mimeType });
      const ext = rec.mimeType.includes('mp4') ? 'mp4' : 'webm';
      downloadBlob(blob, `${project?.deck.title || 'stagecraft'}-${Date.now()}.${ext}`);
      cleanup();
      toast('录制完成，已开始下载', 'ok');
    };
    recorder.current = rec;
    try {
      rec.start(250);
    } catch {
      cleanup();
      toast('录制启动失败', 'error');
      return;
    }
    setRecording(true);
    play();

    // 到片尾自动停止
    const stopAt = s.timeline.duration;
    timerRef.current = window.setInterval(() => {
      if (transport.time >= stopAt - 0.05 && rec.state === 'recording') {
        pause();
        rec.stop();
      }
    }, 120);
  }, [bitrate, fps, project?.deck.title, setUi]);

  const stopRecording = () => {
    pause();
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };

  useEffect(() => () => {
    pending.current = false;
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  if (!project) return null;
  const editList = buildEditList(project);
  const hasVoiceover = project.script.beats.some((beat) => beat.voiceover);

  // 倒计时浮层（不属于任何一侧的 UI，单独渲染）
  const countdownLayer = countdown !== null && (
    <div className="rec-countdown">
      <div className="num">{countdown}</div>
      <div className="tip">录制将在 {countdown} 秒后开始 · 请勿切换标签页</div>
    </div>
  );

  // 录制中：隐藏整个弹窗，只留一个悬浮的停止键（否则弹窗会被录进画面）
  if (recording) {
    return (
      <>
        {countdownLayer}
        <div className="rec-stopbar" style={{ position: 'fixed', right: 22, bottom: 22, zIndex: 400, display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="badge warn">录制中 · 请保持本标签页在前台</span>
          <button className="btn danger" onClick={stopRecording}>■ 停止并保存</button>
        </div>
      </>
    );
  }

  return (
    <>
    {countdownLayer}
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            <span className="modal-title">导出</span>
            <div className="seg">
              <button className={tab === 'video' ? 'on' : ''} onClick={() => setTab('video')}>录制视频</button>
              <button className={tab === 'handoff' ? 'on' : ''} onClick={() => setTab('handoff')}>交给剪辑软件</button>
              <button className={tab === 'json' ? 'on' : ''} onClick={() => setTab('json')}>项目 JSON</button>
            </div>
          </div>
          <button className="close-x" onClick={onClose}>×</button>
        </div>

        <div className="modal-body">
          {tab === 'video' && (
            <>
              <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 260 }}>
                  <div className="field">
                    <div className="field-label">帧率</div>
                    <select value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                      <option value={24}>24 fps（电影感）</option>
                      <option value={30}>30 fps（推荐）</option>
                      <option value={60}>60 fps（更顺滑）</option>
                    </select>
                  </div>
                  <div className="field">
                    <div className="field-label">码率 <span style={{ color: 'var(--text-faint)' }}>{bitrate} Mbps</span></div>
                    <input type="range" min={4} max={30} step={1} value={bitrate} onChange={(e) => setBitrate(Number(e.target.value))} />
                  </div>
                  <div className="field">
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: 'var(--text-dim)', cursor: 'pointer' }}>
                      <input type="checkbox" checked={ui.captions} onChange={(e) => setUi({ captions: e.target.checked })} style={{ width: 13, height: 13, accentColor: '#c9a86a' }} />
                      烧录中文字幕
                    </label>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: 'var(--text-dim)', cursor: 'pointer', marginTop: 6 }}>
                      <input type="checkbox" checked={ui.letterbox} onChange={(e) => setUi({ letterbox: e.target.checked })} style={{ width: 13, height: 13, accentColor: '#c9a86a' }} />
                      2.35:1 电影黑边
                    </label>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: 'var(--text-dim)', cursor: 'pointer', marginTop: 6 }}>
                      <input type="checkbox" checked={ui.grain} onChange={(e) => setUi({ grain: e.target.checked })} style={{ width: 13, height: 13, accentColor: '#c9a86a' }} />
                      泛光 / 胶片颗粒 / 暗角
                    </label>
                  </div>
                  {!recording ? (
                    <button className="btn primary" onClick={startRecording}>● 开始录制全片</button>
                  ) : (
                    <button className="btn danger" onClick={stopRecording}>■ 停止录制</button>
                  )}
                  <div className="hint" style={{ marginTop: 8 }}>
                    录制会全屏播放一次并实时捕获画布，时长约 {Math.round(useStudio.getState().timeline?.duration ?? 0)} 秒。
                    为保证画质，录制期间请勿切换标签页。
                    {hasVoiceover ? '优先生成含配音的 WebM。' : '生成 WebM / MP4（浏览器支持 H.264 时优先 MP4）。'}
                  </div>
                </div>

                <div style={{ flex: 1, minWidth: 240 }}>
                  <div className="section-title">录制前检查</div>
                  <ul style={{ fontSize: 12, color: 'var(--text-dim)', lineHeight: 2, paddingLeft: 18, margin: 0 }}>
                    <li>浏览器标签页保持在前台（后台会降帧）</li>
                    <li>画幅按项目设定（当前 {aspect}），舞台框就是成片构图</li>
                    <li>字幕与标题卡会被一起录进画面</li>
                    <li>录制结束后自动下载文件</li>
                  </ul>
                  <div style={{ marginTop: 14, padding: 10, border: '1px solid var(--line)', borderRadius: 8, fontSize: 11.5, color: 'var(--text-faint)', lineHeight: 1.75 }}>
                    需要 4K / 透明背景 / 逐帧精确？用「交给剪辑软件」导出剪辑清单与逐帧时间码，
                    在 Blender、After Effects 或 DaVinci 中按清单合成。
                  </div>
                </div>
              </div>

            </>
          )}

          {tab === 'handoff' && (
            <>
              <div style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 12, lineHeight: 1.8 }}>
                这是可直接导入剪辑软件的分镜清单：每一幕的绝对起止时间、机位、特效、字幕都列出了，
                配合 3D 引擎逐帧渲染（`stateAt(t)`）即可得到完全一致的画面。
              </div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <button className="btn small" onClick={() => {
                  const blob = new Blob([JSON.stringify(editList, null, 2)], { type: 'application/json' });
                  downloadBlob(blob, `${project.deck.title}-editlist.json`);
                }}>下载 JSON 剪辑清单</button>
                <button className="btn small" onClick={() => {
                  const header = 'index,start,end,duration,type,label,camera,effects,caption\n';
                  const rows = editList.beats.map((b) =>
                    [b.index, b.start.toFixed(2), b.end.toFixed(2), b.duration.toFixed(2), b.type,
                      `"${b.label.replace(/"/g, "'")}"`, b.camera ?? '', `"${(b.effects ?? []).join(' ')}"`,
                      `"${(b.caption ?? '').replace(/"/g, "'")}"`].join(','));
                  const blob = new Blob([header + rows.join('\n')], { type: 'text/csv' });
                  downloadBlob(blob, `${project.deck.title}-editlist.csv`);
                }}>下载 CSV（Excel 可读）</button>
                <button className="btn small" onClick={() => {
                  const blob = new Blob([editList.srt], { type: 'text/plain' });
                  downloadBlob(blob, `${project.deck.title}.srt`);
                }}>下载 SRT 字幕</button>
              </div>
              <pre className="code" style={{ maxHeight: 340 }}>{editList.text}</pre>
            </>
          )}

          {tab === 'json' && (
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                <button className="btn small" onClick={() => {
                  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
                  downloadBlob(blob, `${project.deck.title}.json`);
                }}>下载项目 JSON</button>
                <button className="btn small" onClick={() => {
                  void navigator.clipboard.writeText(JSON.stringify(project, null, 2));
                  toast('已复制到剪贴板', 'ok');
                }}>复制</button>
              </div>
              <pre className="code" style={{ maxHeight: 420 }}>{JSON.stringify(project, null, 2)}</pre>
            </>
          )}
        </div>
      </div>
    </div>
    </>
  );
}

'use client';

/**
 * 模拟器存档独立页：以列表形式展示全部存档，支持按文件夹筛选、新建文件夹、
 * 移动归档、删除，以及直接打开某份存档继续游玩。
 *
 * 原先这些操作挤在首页左上角的浮层里，页面空间小、层级也乱；
 * 现在独立成一个路径 /saves，左侧仍是「宫殿运镜预设」这类快捷入口。
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, type SimulatorSaveSummary } from '../api';
import { toast, useToast } from './toast';
import { BrandHome } from './BrandHome';
import { palaceShots } from '../simulator/palacePresets';

export interface SavesPageProps {
  /** 浮层选择模式：点击存档时把 id 交回调用方，而不是直接跳转到 /simulator/<id> */
  onPickSave?: (id: string) => void;
  /** 浮层模式下显示的关闭按钮 */
  onClose?: () => void;
  /** 作为浮层嵌入时改用轻量外壳，避免与主页面的 <main> 嵌套 */
  embedded?: boolean;
}

export function SavesPage({ onPickSave, onClose, embedded = false }: SavesPageProps = {}) {
  const router = useRouter();
  const [saves, setSaves] = useState<SimulatorSaveSummary[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [activeFolder, setActiveFolder] = useState('全部');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const toasts = useToast((s) => s.items);

  const refresh = async () => {
    try {
      const [list, folderList] = await Promise.all([api.listSimulatorSaves(), api.listSimulatorSaveFolders()]);
      setSaves(list);
      setFolders(folderList);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const visible = activeFolder === '全部'
    ? saves
    : activeFolder === '未归类'
      ? saves.filter((s) => !s.folder)
      : saves.filter((s) => s.folder === activeFolder);

  // 全部视图按文件夹分组（文件夹顺序 → 未归类殿后）
  const groups = useMemo(() => activeFolder === '全部'
    ? [...folders, ...saves.map((s) => s.folder).filter((f): f is string => Boolean(f) && !folders.includes(f))]
        .map((name) => ({ name, items: saves.filter((s) => s.folder === name) }))
        .filter((g) => g.items.length > 0)
        .concat(saves.some((s) => !s.folder) ? [{ name: '未归类', items: saves.filter((s) => !s.folder) }] : [])
    : [{ name: '', items: visible }], [activeFolder, folders, saves, visible]);

  const removeSave = async (id: string) => {
    if (deleting) return;
    if (!confirm('删除这个模拟器存档？')) return;
    setDeleting(id);
    try {
      await api.deleteSimulatorSave(id);
      toast('存档已删除', 'ok');
      void refresh();
    } catch (err) {
      toast(`删除失败：${(err as Error).message}`, 'error');
    } finally {
      setDeleting(null);
    }
  };

  const createFolder = async () => {
    const name = window.prompt('新文件夹名称');
    if (!name?.trim()) return;
    try {
      await api.createSimulatorSaveFolder(name.trim());
      setActiveFolder(name.trim().slice(0, 80));
      toast(`已创建文件夹「${name.trim()}」`, 'ok');
      void refresh();
    } catch (err) {
      toast(`创建文件夹失败：${(err as Error).message}`, 'error');
    }
  };

  const moveSave = async (id: string, folder: string) => {
    try {
      await api.moveSimulatorSave(id, folder);
      toast(folder ? `已移入「${folder}」` : '已移出文件夹', 'ok');
      void refresh();
    } catch (err) {
      toast(`整理存档失败：${(err as Error).message}`, 'error');
    }
  };

  /** 把一份存档复制成模板：原存档保留，模板本体可被外部服务读取/复制 */
  const convertToTemplate = async (s: SimulatorSaveSummary) => {
    if (deleting) return;
    if (!confirm(`把存档「${s.title}」转为模板？原存档会保留，模板在 /templates 里单独管理。`)) return;
    setDeleting(s.id);
    try {
      await api.createTemplate({ fromSaveId: s.id, title: `${s.title} · 模板` });
      toast('已创建模板（原存档保留）', 'ok');
    } catch (err) {
      toast(`创建模板失败：${(err as Error).message}`, 'error');
    } finally {
      setDeleting(null);
    }
  };

  const openSave = (id: string) => {
    if (onPickSave) onPickSave(id);
    else router.push(`/simulator/${encodeURIComponent(id)}`);
  };

  const content = (
    <>
      <div className="modal-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {!embedded && <BrandHome />}
          <h1 className="modal-title">{embedded ? '载入存档' : '存档'}</h1>
          <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>
            {embedded ? '选择一份存档载入当前模拟器' : `共 ${saves.length} 份 · 模拟器舞台`}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {offline ? <span className="badge warn">服务端未连接</span> : <span className="badge ok">已连接</span>}
          <button className="btn small ghost" onClick={() => void refresh()}>刷新</button>
          {onClose && <button className="btn small ghost" onClick={onClose} autoFocus aria-label="关闭载入存档浮层">关闭</button>}
        </div>
      </div>

      <div className="modal-body">
        <div className="saves-toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <label style={{ fontSize: 12, color: 'var(--text-dim)' }}>文件夹</label>
            <select aria-label="按文件夹筛选存档" value={activeFolder} onChange={(e) => setActiveFolder(e.target.value)}>
              <option value="全部">全部存档（{saves.length}）</option>
              <option value="未归类">未归类（{saves.filter((s) => !s.folder).length}）</option>
              {folders.map((folder) => (
                <option key={folder} value={folder}>{folder}（{saves.filter((s) => s.folder === folder).length}）</option>
              ))}
            </select>
            <button className="btn small" onClick={() => void createFolder()}>＋ 新建文件夹</button>
          </div>
          {embedded
            ? <span style={{ fontSize: 11, color: 'var(--text-faint)' }}>点击存档标题或「载入」即可切换</span>
            : <Link className="btn small ghost" href="/simulator">打开模拟器 →</Link>}
        </div>

        <div className="saves-layout">
          {/* 主列表 */}
          <section className="saves-list" aria-label="存档列表">
            {saves.length === 0 ? (
              <div className="empty" style={{ height: 220 }}>
                暂无模拟器存档。进入模拟器后保存，就会出现在这里。
              </div>
            ) : visible.length === 0 ? (
              <div className="empty" style={{ height: 160 }}>此文件夹暂无存档</div>
            ) : (
              groups.map((group) => (
                <div key={group.name || 'selected'} className="saves-group">
                  {group.name && <div className="saves-group-title">{group.name}</div>}
                  {group.items.map((s) => (
                    <article key={s.id} className="saves-row">
                      <button
                        type="button"
                        className="saves-row-main"
                        onClick={() => openSave(s.id)}
                        title={`${embedded ? '载入' : '打开'}「${s.title}」`}
                      >
                        <span className="saves-row-title">
                          {s.automatic && <span className="saves-row-auto" title="自动存档">↻</span>}
                          {s.title}
                        </span>
                        {s.description ? <span className="saves-row-desc">{s.description}</span> : null}
                        <span className="saves-row-meta">
                          <span>{s.cardCount} 张卡</span>
                          <span>{new Date(s.updatedAt).toLocaleString('zh-CN', { hour12: false }).slice(0, 16)}</span>
                        </span>
                      </button>
                      <div className="saves-row-actions">
                        <select
                          aria-label={`整理存档：${s.title}`}
                          value={s.folder || ''}
                          onChange={(e) => void moveSave(s.id, e.target.value)}
                        >
                          <option value="">未归类</option>
                          {folders.map((folder) => <option key={folder} value={folder}>{folder}</option>)}
                        </select>
                        <button className="btn small primary" onClick={() => openSave(s.id)}>{embedded ? '载入' : '打开'}</button>
                        {!embedded && (
                          <button className="btn small ghost" disabled={deleting === s.id} title="复制为可复用模板（原存档保留）"
                            onClick={() => void convertToTemplate(s)}>转模板</button>
                        )}
                        <button className="btn small danger" disabled={deleting === s.id} onClick={() => void removeSave(s.id)}>
                          {deleting === s.id ? '删除中…' : '删除'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ))
            )}
          </section>

          {/* 侧栏：宫殿运镜预设 */}
          <aside className="saves-side" aria-label="宫殿运镜预设">
            <div className="saves-side-title">宫殿运镜预设</div>
            <p className="saves-side-hint">在模拟器中一键载入一段宫殿镜头。</p>
            <div className="saves-side-list">
              {palaceShots.map((shot) => (
                <button key={shot.id} className="btn small ghost" style={{ justifyContent: 'space-between' }}
                  onClick={() => router.push('/simulator?preset=' + shot.id)}>
                  <span>{shot.title}</span>
                  <span style={{ color: 'var(--text-faint)' }}>{shot.seconds}s</span>
                </button>
              ))}
            </div>
          </aside>
        </div>
      </div>

      <div className="toast-wrap">{toasts.map((item) => <div className="toast" key={item.id}>{item.text}</div>)}</div>
    </>
  );

  return embedded
    ? <div className="library-page saves-embedded">{content}</div>
    : <main className="library-page">{content}</main>;
}

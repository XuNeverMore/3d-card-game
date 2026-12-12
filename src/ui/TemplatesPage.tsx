'use client';

/**
 * 模板独立页 /templates：网格展示可复用的模拟器模板。
 * - 模板本体只读：要二次创作必须「载入副本」，走 /api/templates/[id]/copy 复制成新存档；
 * - 删除是假删除（移入回收站），二次确认后仍可从回收站还原或彻底删除；
 * - 顶部存档入口之外单独一个「模板」入口，外部服务也可通过 HTTP 接口获取/复制模板。
 */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api, type TemplateSummary, type SimulatorSaveSummary } from '../api';
import { toast, useToast } from './toast';
import { BrandHome } from './BrandHome';

export interface TemplatesPageProps {
  /** 浮层选择模式：复制模板后把新存档 id 交回调用方 */
  onPickSave?: (id: string) => void;
  /** 浮层关闭按钮 */
  onClose?: () => void;
  /** 作为浮层嵌入时不使用独立 <main> 外壳 */
  embedded?: boolean;
}

export function TemplatesPage({ onPickSave, onClose, embedded = false }: TemplatesPageProps = {}) {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateSummary[]>([]);
  const [trashed, setTrashed] = useState<TemplateSummary[]>([]);
  const [saves, setSaves] = useState<SimulatorSaveSummary[]>([]);
  const [view, setView] = useState<'active' | 'trash'>('active');
  const [folder, setFolder] = useState('全部');
  const [busy, setBusy] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [editing, setEditing] = useState<TemplateSummary | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const toasts = useToast((s) => s.items);

  // 点击卡片外关闭「更多」弹层
  useEffect(() => {
    if (!menuFor) return;
    const close = (event: PointerEvent) => {
      if (!(event.target as HTMLElement | null)?.closest('.template-more-wrap')) setMenuFor(null);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menuFor]);

  const refresh = async () => {
    try {
      const [active, recycled, allSaves] = await Promise.all([
        api.listTemplates(false),
        api.listTemplates(true),
        api.listSimulatorSaves(),
      ]);
      setTemplates(active);
      setTrashed(recycled);
      setSaves(allSaves);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const list = view === 'active' ? templates : trashed;
  const folders = useMemo(
    () => [...new Set(templates.map((t) => t.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    [templates],
  );
  const visible = folder === '全部' ? list : folder === '未归类' ? list.filter((t) => !t.folder) : list.filter((t) => t.folder === folder);

  /** 载入模板 = 复制一份新的普通存档再跳转，模板本体绝不改写 */
  const loadCopy = async (t: TemplateSummary) => {
    if (busy) return;
    setBusy(t.id);
    try {
      const record = await api.copyTemplate(t.id);
      toast(`已从模板复制出新存档「${record.title}」，模板本体未改动`, 'ok');
      if (onPickSave) onPickSave(record.id);
      else router.push(`/simulator/${encodeURIComponent(record.id)}`);
    } catch (err) {
      toast(`复制模板失败：${(err as Error).message}`, 'error');
      setBusy(null);
    }
  };

  /** 进入模拟器编辑模板本体：舞台内容直接写回该模板（与「载入副本」的复制流程不同） */
  const enterEditor = (t: TemplateSummary) => {
    if (busy) return;
    router.push('/simulator/template/' + encodeURIComponent(t.id));
  };

  /** 打开编辑弹窗：只改名称与简介，不动舞台 state */
  const openEdit = (t: TemplateSummary) => {
    setMenuFor(null);
    setEditing(t);
    setEditTitle(t.title);
    setEditDesc(t.description || '');
  };

  const saveEdit = async () => {
    if (!editing || savingEdit) return;
    const title = editTitle.trim();
    if (!title) { toast('名称不能为空', 'error'); return; }
    setSavingEdit(true);
    try {
      await api.updateTemplate(editing.id, { title, description: editDesc.trim() });
      toast('模板已更新', 'ok');
      setEditing(null);
      void refresh();
    } catch (err) {
      toast(`保存失败：${(err as Error).message}`, 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  /** 假删除：二次确认后移入回收站 */
  const remove = async (t: TemplateSummary) => {
    setMenuFor(null);
    if (busy) return;
    if (!confirm(`把模板「${t.title}」移入回收站？模板本体不会被删除，可在回收站还原。`)) return;
    setBusy(t.id);
    try {
      await api.trashTemplate(t.id);
      toast('模板已移入回收站', 'ok');
      void refresh();
    } catch (err) {
      toast(`移入回收站失败：${(err as Error).message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const restore = async (t: TemplateSummary) => {
    if (busy) return;
    setBusy(t.id);
    try {
      await api.restoreTemplate(t.id);
      toast('模板已还原', 'ok');
      void refresh();
    } catch (err) {
      toast(`还原失败：${(err as Error).message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  /** 彻底删除：二次确认 */
  const purge = async (t: TemplateSummary) => {
    if (busy) return;
    if (!confirm(`彻底删除模板「${t.title}」？此操作不可恢复，由它复制出的存档不受影响。`)) return;
    setBusy(t.id);
    try {
      await api.purgeTemplate(t.id);
      toast('模板已彻底删除', 'ok');
      void refresh();
    } catch (err) {
      toast(`彻底删除失败：${(err as Error).message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  /** 从已有存档转为模板（原存档保留） */
  const createFromSave = async () => {
    if (!saves.length) {
      toast('还没有普通存档，先在模拟器里保存一份舞台', 'error');
      return;
    }
    const options = saves.map((s, i) => `${i + 1}. ${s.title}`).join('\n');
    const answer = window.prompt(`输入要转为模板的存档序号：\n${options}`);
    if (!answer) return;
    const idx = Number(answer) - 1;
    const source = saves[idx];
    if (!source) { toast('序号无效', 'error'); return; }
    const title = window.prompt('模板名称（可直接留空沿用存档标题）', `${source.title} · 模板`);
    if (title === null) return;
    setBusy('create');
    try {
      await api.createTemplate({ fromSaveId: source.id, title: title.trim() || undefined });
      toast('已从存档创建模板（原存档保留）', 'ok');
      void refresh();
    } catch (err) {
      toast(`创建模板失败：${(err as Error).message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const content = (
    <>
      <div className="modal-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          {!embedded && <BrandHome />}
          <h1 className="modal-title">{embedded ? '载入模板' : '模板'}</h1>
          <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>
            {embedded ? '点「载入副本」复制模板后修改，本体永远不变' : `可复用的舞台母本 · ${templates.length} 份 · 载入时自动复制副本，本体永远不变`}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {offline ? <span className="badge warn">服务端未连接</span> : <span className="badge ok">已连接</span>}
          <button className="btn small ghost" onClick={() => void refresh()}>刷新</button>
          {!embedded && (
            <button className="btn small" disabled={busy === 'create'} onClick={() => void createFromSave()}>
              {busy === 'create' ? '创建中…' : '＋ 从存档创建模板'}
            </button>
          )}
          {onClose && <button className="btn small ghost" onClick={onClose} autoFocus aria-label="关闭载入模板浮层">关闭</button>}
        </div>
      </div>

      <div className="modal-body">
        <div className="saves-toolbar">
          <div className="seg" style={{ marginLeft: 0 }}>
            <button className={view === 'active' ? 'on' : ''} onClick={() => { setView('active'); setFolder('全部'); }}>
              模板（{templates.length}）
            </button>
            <button className={view === 'trash' ? 'on' : ''} onClick={() => { setView('trash'); setFolder('全部'); }}>
              回收站（{trashed.length}）
            </button>
          </div>
          {view === 'active' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <label style={{ fontSize: 12, color: 'var(--text-dim)', whiteSpace: 'nowrap', flex: 'none' }}>文件夹</label>
              <select aria-label="按文件夹筛选模板" value={folder} onChange={(e) => setFolder(e.target.value)}>
                <option value="全部">全部（{templates.length}）</option>
                <option value="未归类">未归类（{templates.filter((t) => !t.folder).length}）</option>
                {folders.map((f) => <option key={f} value={f}>{f}（{templates.filter((t) => t.folder === f).length}）</option>)}
              </select>
            </div>
          )}
          <div className="spacer" />
          {!embedded && (
            <>
              <Link className="btn small ghost" href="/simulator">打开模拟器 →</Link>
              <Link className="btn small ghost" href="/saves">存档列表 →</Link>
            </>
          )}
        </div>

        {view === 'trash' && (
          <p className="templates-hint">这里是被假删除的模板，原始数据完整保留。还原后可继续复用，彻底删除不可恢复。</p>
        )}

        {visible.length === 0 ? (
          <div className="empty" style={{ height: 240 }}>
            {view === 'trash' ? '回收站是空的' : '暂无模板。可从左侧存档列表把已有存档转为模板，或在模拟器顶栏「存为模板」。'}
          </div>
        ) : (
          <div className="templates-grid">
            {visible.map((t) => (
              <article key={t.id} className="template-item">
                <div className="template-item-head">
                  <span className="template-item-glyph" aria-hidden="true">✧</span>
                  <span className="template-item-title" title={t.title}>{t.title}</span>
                  {view === 'active' && (
                    <div className="template-more-wrap">
                      <button
                        type="button"
                        className="template-more"
                        aria-label={`更多操作：${t.title}`}
                        aria-haspopup="menu"
                        aria-expanded={menuFor === t.id}
                        title="更多操作"
                        onClick={() => setMenuFor(menuFor === t.id ? null : t.id)}
                      >⋮</button>
                      {menuFor === t.id && (
                        <div className="template-popup" role="menu">
                          <button type="button" role="menuitem" onClick={() => openEdit(t)}>编辑</button>
                          <button type="button" role="menuitem" className="danger" disabled={busy === t.id}
                            onClick={() => void remove(t)}>删除</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {t.folder && <span className="template-item-folder">{t.folder}</span>}
                {t.description && <p className="template-item-desc" title={t.description}>{t.description}</p>}
                <div className="template-item-meta">
                  <span>{t.cardCount} 张卡</span>
                  <span>{new Date(t.updatedAt).toLocaleString('zh-CN', { hour12: false }).slice(0, 16)}</span>
                </div>
                <div className="template-item-actions">
                  {view === 'active' ? (
                    <>
                      <button className="btn small primary" disabled={busy === t.id} onClick={() => void loadCopy(t)}>
                        {busy === t.id ? '复制中…' : '载入副本'}
                      </button>
                      <button
                        type="button"
                        className="template-item-edit"
                        aria-label={`编辑模板内容：${t.title}`}
                        title="进入模拟器编辑模板的舞台内容（直接写回模板本体）"
                        disabled={busy === t.id}
                        onClick={() => enterEditor(t)}
                      >✎</button>
                    </>
                  ) : (
                    <>
                      <button className="btn small" disabled={busy === t.id} onClick={() => void restore(t)}>还原</button>
                      <button className="btn small danger" disabled={busy === t.id} onClick={() => void purge(t)}>彻底删除</button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {editing && (
        <div className="tpl-edit-mask" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !savingEdit) setEditing(null);
        }}>
          <section className="tpl-edit-dialog" role="dialog" aria-modal="true" aria-label="编辑模板">
            <div className="modal-head">
              <h2 className="modal-title">编辑模板</h2>
              <button className="btn small ghost" disabled={savingEdit} onClick={() => setEditing(null)} aria-label="关闭">关闭</button>
            </div>
            <div className="tpl-edit-body">
              <label className="tpl-edit-field">
                <span>名称</span>
                <input value={editTitle} maxLength={120} autoFocus
                  onChange={(e) => setEditTitle(e.target.value)} placeholder="模板名称" />
              </label>
              <label className="tpl-edit-field">
                <span>简介</span>
                <textarea value={editDesc} maxLength={500} rows={5}
                  onChange={(e) => setEditDesc(e.target.value)} placeholder="这个模板适合做什么？可用于哪些场景？" />
                <small>{editDesc.length} / 500</small>
              </label>
              <p className="tpl-edit-hint">只修改名称与简介，舞台内容保持原样；已复制出的副本不会受影响。</p>
            </div>
            <div className="tpl-edit-actions">
              <button className="btn small ghost" disabled={savingEdit} onClick={() => setEditing(null)}>取消</button>
              <button className="btn small primary" disabled={savingEdit} onClick={() => void saveEdit()}>
                {savingEdit ? '保存中…' : '保存'}
              </button>
            </div>
          </section>
        </div>
      )}

      <div className="toast-wrap">{toasts.map((item) => <div className="toast" key={item.id}>{item.text}</div>)}</div>
    </>
  );

  return embedded
    ? <div className="library-page templates-embedded">{content}</div>
    : <main className="library-page templates-page">{content}</main>;
}

import { useStudio } from '../store';
import { toast } from './toast';
import { saveProjectToServer } from './persist';

/** Ctrl/⌘+S 与顶栏「保存」按钮共用的保存动作（失败时回落到本地草稿） */
export async function saveProject() {
  const p = useStudio.getState().project;
  if (!p) return;
  useStudio.getState().setSaving(true);
  try {
    await saveProjectToServer(p);
    useStudio.getState().markSaved(new Date().toISOString());
    toast('已保存到项目库', 'ok');
  } catch (err) {
    // 服务端不可用时，至少让用户能把 JSON 存下来（这是唯一的真相来源）
    toast(`保存失败：${(err as Error).message}`, 'error', {
      label: '下载备份 JSON',
      run: () => {
        const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${p.deck.title || '史卡项目'}.json`;
        a.click();
        URL.revokeObjectURL(url);
      },
    });
  } finally {
    useStudio.getState().setSaving(false);
  }
}

/** 全局唯一的事件监听：App 与 TopBar 都能触发，但只保存一次 */
export function bindSaveShortcut() {
  const handler = () => void saveProject();
  document.addEventListener('stagecraft:save', handler);
  return () => document.removeEventListener('stagecraft:save', handler);
}

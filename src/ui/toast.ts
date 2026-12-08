import { create } from 'zustand';

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'ok' | 'warn' | 'error';
  /** 可点的后续动作，例如"保存失败 → 下载备份" */
  action?: { label: string; run: () => void };
}

interface ToastState {
  items: Toast[];
  push: (text: string, tone?: Toast['tone'], action?: Toast['action']) => void;
  drop: (id: number) => void;
}

let seq = 1;

export const useToast = create<ToastState>((set) => ({
  items: [],
  push: (text, tone = 'info', action) => {
    const id = seq++;
    set((s) => ({ items: [...s.items, { id, text, tone, action }] }));
    // 带动作的提示留久一点，否则用户来不及点
    window.setTimeout(() => set((s) => ({ items: s.items.filter((t) => t.id !== id) })), action ? 9000 : tone === 'error' ? 5200 : 3000);
  },
  drop: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));

export const toast = (text: string, tone?: Toast['tone'], action?: Toast['action']) =>
  useToast.getState().push(text, tone, action);

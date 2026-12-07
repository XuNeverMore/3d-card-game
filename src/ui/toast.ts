import { create } from 'zustand';

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'ok' | 'warn' | 'error';
}

interface ToastState {
  items: Toast[];
  push: (text: string, tone?: Toast['tone']) => void;
  drop: (id: number) => void;
}

let seq = 1;

export const useToast = create<ToastState>((set) => ({
  items: [],
  push: (text, tone = 'info') => {
    const id = seq++;
    set((s) => ({ items: [...s.items, { id, text, tone }] }));
    window.setTimeout(() => set((s) => ({ items: s.items.filter((t) => t.id !== id) })), tone === 'error' ? 5200 : 3000);
  },
  drop: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));

export const toast = (text: string, tone?: Toast['tone']) => useToast.getState().push(text, tone);

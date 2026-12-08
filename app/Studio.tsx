'use client';

import dynamic from 'next/dynamic';
import { ErrorBoundary } from '../src/ui/ErrorBoundary';

/**
 * 浏览器外壳：把 Vite 时代的 `src/main.tsx` 换成 Next 的客户端挂载。
 * - `ssr: false`：3D 舞台 / canvas / localStorage 都依赖浏览器，服务端渲染没有意义。
 * - `ErrorBoundary`：WebGL 崩溃时给出可操作提示，而不是整页白屏。
 */
const StudioApp = dynamic(() => import('../src/App').then((m) => m.App), {
  ssr: false,
  loading: () => (
    <div className="boot-screen">
      <div className="boot-glyph">史</div>
      <div className="boot-text">正在展开沙盘…</div>
    </div>
  ),
});

export function Studio({ projectId }: { projectId?: string }) {
  return (
    <ErrorBoundary>
      <StudioApp projectId={projectId} />
    </ErrorBoundary>
  );
}

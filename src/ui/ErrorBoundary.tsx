import React from 'react';

interface Props { children: React.ReactNode }
interface State { error: Error | null; info: string }

/** 3D / WebGL 崩溃时给出可操作提示，而不是白屏（移动端设备尤其常见） */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, info: '' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[stagecraft]', error, info);
    this.setState({ info: info.componentStack?.slice(0, 800) ?? '' });
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 40, maxWidth: 720, margin: '0 auto', color: 'var(--text)' }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 22, marginBottom: 12 }}>渲染出错</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-dim)', lineHeight: 1.8, marginBottom: 16 }}>
            多半是 WebGL 初始化失败或显卡不支持浮点渲染目标。可以尝试：
            <br />· 用 Chrome / Edge 打开，并开启硬件加速
            <br />· 关闭「胶片颗粒 / 泛光」后重试（右上角 ◧ 面板）
            <br />· 降低窗口尺寸或关闭其他占用 GPU 的标签页
          </div>
          <pre className="code" style={{ maxHeight: 220 }}>{this.state.error.message}\n{this.state.info}</pre>
          <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
            <button className="btn" onClick={() => this.setState({ error: null, info: '' })}>重试</button>
            <button className="btn ghost" onClick={() => {
              try {
                const keys: string[] = [];
                for (let i = 0; i < localStorage.length; i++) {
                  const k = localStorage.key(i);
                  if (k && k.startsWith('stagecraft.project.v1.')) keys.push(k);
                }
                keys.forEach((k) => localStorage.removeItem(k));
              } catch { /* ignore */ }
              location.reload();
            }}>
              清空本地草稿并刷新
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

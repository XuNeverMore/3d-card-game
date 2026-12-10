import type { Metadata, Viewport } from 'next';
import './globals.css';
import './imported/imported.css';

export const metadata: Metadata = {
  title: '史卡 STAGECRAFT · 历史卡牌短片工作台',
  description: '把历史脚本拆成卡牌，在 3D 舞台上俯瞰排演，一键录制成短片。',
};

export const viewport: Viewport = {
  themeColor: '#0b0a09',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}

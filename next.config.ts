import type { NextConfig } from 'next';

/**
 * 史卡 STAGECRAFT —— Next.js 配置
 *
 * · 卡面 PNG 由服务端用 @napi-rs/canvas 渲染，属于原生模块，必须外部化（不打进 bundle）。
 * · 开发服务器在 Arena 预览里通过 `https://<port>-<sandbox>.e2b.app` 代理访问，
 *   所以放行这类来源的 dev 请求（否则 HMR / RSC 请求会被拦）。
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@napi-rs/canvas'],
  allowedDevOrigins: ['*.e2b.app', 'localhost', '127.0.0.1'],
  // 不要每次 dev 启动都往仓库里塞升级提示文件（AGENTS.md）
  experimental: { agentUpgrade: false },
};

export default nextConfig;

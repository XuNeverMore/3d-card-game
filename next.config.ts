import type { NextConfig } from 'next';

/**
 * 史卡 STAGECRAFT —— Next.js 配置
 *
 * · @napi-rs/canvas 是原生模块（服务端出卡面 PNG 用），必须外部化，不能打进 bundle。
 * · 开发服务器在 Arena 预览里通过 `https://<port>-<sandbox>.e2b.app` 代理访问，
 *   所以要放行这类来源的 dev 请求（否则 HMR / RSC 请求会被拦）。
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@napi-rs/canvas'],
  allowedDevOrigins: ['*.e2b.app', 'localhost', '127.0.0.1'],
  // 不要每次 dev 启动都往仓库里塞 AGENTS.md（升级提示 / 规则文件）
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;

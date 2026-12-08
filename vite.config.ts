import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
    // The Arena preview proxies through a sandbox-specific host name.
    allowedHosts: true,
    // HMR 走同源（Arena 预览代理的 443），避免跨端口连接失败
    hmr: { protocol: 'wss', clientPort: 443 },
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 2400,
  },
});

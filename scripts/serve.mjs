/**
 * 生产入口：`npm start`
 *
 * Next 的 `next start` 默认监听 localhost；在 Arena 的预览里必须监听 0.0.0.0
 * （预览是 `https://<port>-<sandbox>.e2b.app` 的代理）。这里把这两个约定固化下来，
 * 免得换个环境就只剩一个"打不开的 localhost"。
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const port = process.env.PORT || '3000';
const host = process.env.HOSTNAME || '0.0.0.0';

const bin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');

const child = spawn(process.execPath, [bin, 'start', '-H', host, '-p', port], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, NODE_ENV: 'production' },
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => child.kill(sig));
}
child.on('exit', (code) => process.exit(code ?? 0));

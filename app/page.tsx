import { Studio } from './Studio';

/**
 * 工作台是纯客户端的：WebGL、localStorage、canvas 贴图都必须在浏览器里跑，
 * 所以在 Studio 内部用 `next/dynamic({ ssr: false })` 挂载。
 */
export default function Page() {
  return <Studio />;
}

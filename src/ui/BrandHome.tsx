import Link from 'next/link';

interface Props {
  /**
   * 跳转主页前要做的清理（暂停播放、清除讲解聚焦、复位编排模式）。
   * 主页跳转本身由内部的 Link 完成，这里只放副作用。
   */
  onNavigate?: () => void;
  /** 附加到根元素的样式类 */
  className?: string;
}

/**
 * 公用品牌热区：「史卡 STAGECRAFT」。
 * 所有页面共用这一块作为返回主页的入口，不再各自另加「返回主页」按钮。
 */
export function BrandHome({ onNavigate, className = '' }: Props) {
  return (
    <Link
      href="/"
      className={`brand brand-home ${className}`.trim()}
      title="返回主页"
      aria-label="返回主页"
      onClick={onNavigate}
    >
      <span className="brand-mark">史卡</span>
      <span className="brand-en">Stagecraft</span>
    </Link>
  );
}

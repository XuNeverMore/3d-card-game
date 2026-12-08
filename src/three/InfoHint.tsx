/**
 * 空闲提示：卡面右下角那个 ⓘ 是新卡面的「入口」，第一次用的人不会知道。
 * 这里做一条很轻的小提示，点过之后（或带本地记忆）就不再出现。
 */
import { useEffect, useState } from 'react';
import { focusBus } from './bus';

const KEY = 'stagecraft.infoHint.seen';

export function InfoHint() {
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    try {
      setSeen(localStorage.getItem(KEY) === '1');
    } catch {
      setSeen(false);
    }
  }, []);

  useEffect(() => focusBus.subscribe(() => {
    if (!focusBus.request) return;
    try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ }
    setSeen(true);
  }), []);

  if (seen) return null;
  return (
    <div className="info-hint">
      <span className="glyph">ⓘ</span>
      点卡面右下角的 ⓘ 看这张卡的完整简介
    </div>
  );
}

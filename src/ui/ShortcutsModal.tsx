interface Props { onClose: () => void }

const GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: '播放',
    items: [
      ['空格', '播放 / 暂停'],
      ['← / →', '后退 / 前进 1 秒'],
      ['Shift + ← / →', '后退 / 前进 5 秒'],
      ['Home / End', '跳到片头 / 片尾'],
      ['P', '进入 / 退出放映模式'],
      ['F', '全屏'],
    ],
  },
  {
    title: '编辑',
    items: [
      ['Ctrl / ⌘ + S', '保存到项目库'],
      ['Ctrl / ⌘ + K', '打开牌库'],
      ['Ctrl / ⌘ + G', 'AI 脚本拆解'],
      ['1 / 2 / 3', '切换到 卡牌 / 舞台 / 剧本'],
      ['双击左侧卡牌', '跳到该卡的讲解分镜'],
      ['?', '本帮助'],
    ],
  },
];

export function ShortcutsModal({ onClose }: Props) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span className="modal-title">快捷键</span>
          <button className="close-x" onClick={onClose}>×</button>
        </div>
        <div className="modal-body" style={{ display: 'grid', gap: 22 }}>
          {GROUPS.map((g) => (
            <div key={g.title}>
              <div className="section-title">{g.title}</div>
              {g.items.map(([k, v]) => (
                <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--line-soft)', fontSize: 12.5 }}>
                  <span style={{ color: 'var(--text-dim)' }}>{v}</span>
                  <span className="kbd">{k}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

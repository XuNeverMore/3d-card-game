/** 纯前端兜底样例：服务端不可用时也能立刻开始创作 */

export function localDemo() {
  return {
    schemaVersion: 1,
    id: `local-${Date.now().toString(36)}`,
    title: '新短片：未命名',
    deck: {
      id: `deck-${Date.now().toString(36)}`,
      title: '新短片：未命名',
      subtitle: '待补充',
      era: '待定',
      theme: { name: '水墨·竹简', palette: 'ink', preset: 'ink', accent: '#c9a86a', paper: '#efe6d2', fontHeading: '"Noto Serif SC", serif', fontBody: '"Noto Sans SC", sans-serif' },
      stage: { layout: 'arc', camera: 'chronicle', weather: 'clear', terrain: 'plain', timeOfDay: 'dusk', palette: 'ink' },
      cards: [
        {
          id: 'hero',
          kind: 'person',
          name: '主角',
          subtitle: '待定',
          era: '待定',
          summary: '把这张卡换成你的历史人物。',
          details: '在右侧检查器里补充详细简介，点击「讲解位」即可放大展示。',
          stats: [{ label: '统率', value: '—' }, { label: '谋略', value: '—' }],
          color: '#7c5a3a',
        },
        {
          id: 'rival',
          kind: 'person',
          name: '对手',
          subtitle: '待定',
          summary: '第二张卡。',
          details: '对手可以放在「对垒」布局的另一侧。',
          color: '#3f5068',
        },
        {
          id: 'battle',
          kind: 'event',
          name: '关键一战',
          subtitle: '待定',
          summary: '决定走向的那一场仗。',
          details: '事件卡适合配合火焰、烟雾等特效。',
          stats: [{ label: '影响', value: '—' }],
          color: '#a3442f',
        },
      ],
    },
    script: {
      id: `script-${Date.now().toString(36)}`,
      title: '新短片：未命名',
      logline: '',
      beats: [
        { id: 'b1', type: 'prologue', title: '未命名', subtitle: '一段历史的切片', duration: 4 },
        { id: 'b2', type: 'scene', weather: 'clear', terrain: 'plain', timeOfDay: 'dusk', camera: 'crown', duration: 2.5 },
        { id: 'b3', type: 'card', cardId: 'hero', pose: 'slam', detail: true, duration: 8, caption: '从这里开始讲第一个人的故事。' },
        { id: 'b4', type: 'card', cardId: 'rival', pose: 'enter', duration: 5, caption: '对手登场。' },
        { id: 'b5', type: 'layout', preset: 'twin', duration: 2.5 },
        { id: 'b6', type: 'card', cardId: 'battle', pose: 'focus', duration: 7, caption: '给出最关键的一幕。' },
        { id: 'b7', type: 'effect', effect: 'fire', target: 'battle', duration: 4 },
        { id: 'b8', type: 'outro', title: '未完', subtitle: '', lines: [], duration: 5 },
      ],
    },
  };
}

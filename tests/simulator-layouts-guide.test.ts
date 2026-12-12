/** 手册「排列布局」章节由 capabilities.layouts 自动生成（文档 §9） */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TimelineGuide from '../app/simulator/docs/page';
import { capabilities } from '../src/simulator/capabilities';

const html = renderToStaticMarkup(createElement(TimelineGuide));
const catalog = capabilities();

describe('手册「排列布局」章节', () => {
  it('目录里有该章，且插在「对象与属性」之后', () => {
    expect(html).toContain('>排列布局</a>');
    expect(html.indexOf('id="properties"')).toBeLessThan(html.indexOf('id="layouts"'));
    expect(html).toContain('布局 / 模板 / 动效的区别');
    expect(html).toContain('取景、安全框与 2D / 3D 差异');
    expect(html).toContain('界面操作步骤');
  });

  it('参数表与布局目录由同一份 catalog 生成', () => {
    for (const entry of catalog.layouts.catalog) {
      expect(html, entry.id).toContain('id="layout-' + entry.id + '"');
      expect(html, entry.id).toContain('<code>' + entry.id + '</code>');
    }
    const fan = catalog.layouts.catalog.find((e) => e.id === 'fan')!;
    for (const p of fan.params) expect(html).toContain('<code>' + p.name + '</code>');
    expect(html).toContain('capabilities.layouts.catalog');
  });

  it('对象与属性章补了 state.layout，检查与预览章补了布局接口与 resolve 示例', () => {
    expect(html).toContain('id="target-layout"');
    expect(html).toContain('state.layout');
    expect(html).toContain('/api/simulator/layouts');
    expect(html).toContain('/api/simulator/layouts/resolve');
    expect(html).toContain('/api/simulator/layouts/apply');
    expect(html).toContain('&quot;gapX&quot;: 1.2');
  });
});

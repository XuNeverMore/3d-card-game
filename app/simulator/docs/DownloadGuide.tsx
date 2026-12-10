'use client';

import styles from './guide.module.css';
import { downloadBlob } from '../../../src/ui/download';

export function DownloadGuide() {
  function download() {
    const source = document.querySelector('main')?.closest<HTMLElement>('[data-timeline-guide]');
    if (!source) return;
    const clone = source.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-online-only]').forEach(node => node.remove());
    const example = clone.querySelector('[data-example-json]')?.textContent;
    const downloadLink = clone.querySelector('a[download]');
    if (example && downloadLink) downloadLink.setAttribute('href','data:application/json;charset=utf-8,' + encodeURIComponent(example));
    // Keep local anchors and the embedded example usable without the simulator.
    for (const link of clone.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')) {
      link.href = new URL(link.getAttribute('href')!, location.origin).href;
    }
    const rules: string[] = [];
    for (const sheet of Array.from(document.styleSheets)) {
      if (sheet.href && new URL(sheet.href).origin !== location.origin) continue;
      for (const rule of Array.from(sheet.cssRules)) {
        if (Object.values(styles).some(name => rule.cssText.includes('.' + CSS.escape(name)))) rules.push(rule.cssText);
      }
    }
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
      + '<title>时间轴关键帧 JSON 编写手册</title><style>body{margin:0}*{box-sizing:border-box}' + rules.join('\n')
      + '</style><body>' + clone.outerHTML + '</body></html>';
    downloadBlob(new Blob([html], {type:'text/html;charset=utf-8'}), '时间轴关键帧JSON编写手册.html');
  }
  return <button data-online-only onClick={download}>下载离线手册 HTML</button>;
}

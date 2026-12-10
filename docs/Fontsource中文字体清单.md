# Fontsource 中文字体清单与接入说明

> 整理时间：2026-12-09  
> 数据来源：Fontsource 官网 <https://fontsource.org/> 与其「Chinese (Simplified)」分类页 <https://fontsource.org/languages/chinese-simplified>  
> 官网字体数量会随时间增减，本文数字以整理当天官网浏览页为准。

## 1. Fontsource 是什么

Fontsource 官网将自身定位为 **Download & Self-Host Open-Source Fonts**：把开源字体做成 npm 包，让 Web 应用可以自己托管字体文件，而不依赖 Google Fonts 这类外部 CDN。

官方安装文档 <https://fontsource.org/docs/getting-started/install> 的要点：

- 每个字体家族对应一个 npm 包，例如 `@fontsource/open-sans`。
- 如果字体支持可变版本，优先用 `@fontsource-variable/...`：一个包覆盖连续字重，通常比引入多个静态字重文件更省。
- 生成的 CSS 带 `unicode-range`，浏览器只会下载页面实际用到的字符集，一般不需要手动挑选 subset。
- 静态包按字重/样式单独导入，例如 `@fontsource/open-sans/700.css`；中文场景常用 `400.css`。
- 引用字体时要在 CSS 里写 `font-family`；可变包的字体族名通常比静态包多一个 ` Variable` 后缀。

## 2. 官网入口

| 用途 | 链接 |
|---|---|
| 首页 | <https://fontsource.org/> |
| 浏览/筛选字体 | <https://fontsource.org/browse> |
| 安装文档 | <https://fontsource.org/docs/getting-started/install> |
| 简体中文分类 | <https://fontsource.org/languages/chinese-simplified> |
| 繁体中文分类 | <https://fontsource.org/languages/chinese-traditional> |
| Noto Serif SC 字体页 | <https://fontsource.org/fonts/noto-serif-sc> |

## 3. 字体规模与分类

官网首页目前显示约 **2,192 个字体家族**。浏览页分类统计如下（分类可重叠，合计不等于总数）：

| 分类 | 字体家族数 |
|---|---:|
| Sans Serif | 1,045 |
| Display | 899 |
| Serif | 448 |
| Handwriting | 407 |
| Monospace | 105 |
| Symbols | 41 |
| Slab Serif | 34 |
| Icon | 8 |
| Variable fonts | 593 |

语言/文字系统方面，官网列出简体中文 12 个、繁体中文 16 个、日文 69 个、韩文 39 个、西里尔文 300 个、希腊文 122 个、越南文 533 个等。

## 4. 简体中文支持清单（12 个）

### 4.1 字体与风格

| # | 字体名（官方） | 风格备注 | 可变字体 |
|---:|---|---|---|
| 1 | Noto Sans SC | 现代黑体 / 无衬线 | 是 |
| 2 | Noto Serif SC | 思源宋体 / 衬线，本项目当前在用 | 是 |
| 3 | ZCOOL KuaiLe | 站酷快乐体，活泼手写感 | 否 |
| 4 | Ma Shan Zheng | 毛笔书法风格 | 否 |
| 5 | ZCOOL QingKe HuangYou | 站酷庆科黄油体，圆润标题字 | 否 |
| 6 | ZCOOL XiaoWei | 站酷小薇 LOGO 体，标题/标志感 | 否 |
| 7 | Long Cang | 龙藏体，毛笔行书感 | 否 |
| 8 | Zhi Mang Xing | 行书/草书风格 | 否 |
| 9 | Liu Jian Mao Cao | 草书风格 | 否 |
| 10 | WDXL Lubrifont SC | 现代无衬线 | 否 |
| 11 | BaoCanMou HuiTing | 标题风格字体 | 否 |
| 12 | Smiley Sans | 现代展示黑体 | 否 |

### 4.2 对应的 npm 包与 CSS 引用

下表的导入路径均为静态包（固定字重 400）。字体族名要与 CSS 里的 `font-family` 保持一致。

| 字体名 | npm 包 | CSS 导入 | font-family |
|---|---|---|---|
| Noto Sans SC | `@fontsource/noto-sans-sc` | `@fontsource/noto-sans-sc/400.css` | `"Noto Sans SC"` |
| Noto Serif SC | `@fontsource/noto-serif-sc` | `@fontsource/noto-serif-sc/400.css` | `"Noto Serif SC"` |
| ZCOOL KuaiLe | `@fontsource/zcool-kuaile` | `@fontsource/zcool-kuaile/400.css` | `"ZCOOL KuaiLe"` |
| Ma Shan Zheng | `@fontsource/ma-shan-zheng` | `@fontsource/ma-shan-zheng/400.css` | `"Ma Shan Zheng"` |
| ZCOOL QingKe HuangYou | `@fontsource/zcool-qingke-huangyou` | `@fontsource/zcool-qingke-huangyou/400.css` | `"ZCOOL QingKe HuangYou"` |
| ZCOOL XiaoWei | `@fontsource/zcool-xiaowei` | `@fontsource/zcool-xiaowei/400.css` | `"ZCOOL XiaoWei"` |
| Long Cang | `@fontsource/long-cang` | `@fontsource/long-cang/400.css` | `"Long Cang"` |
| Zhi Mang Xing | `@fontsource/zhi-mang-xing` | `@fontsource/zhi-mang-xing/400.css` | `"Zhi Mang Xing"` |
| Liu Jian Mao Cao | `@fontsource/liu-jian-mao-cao` | `@fontsource/liu-jian-mao-cao/400.css` | `"Liu Jian Mao Cao"` |
| WDXL Lubrifont SC | `@fontsource/wdxl-lubrifont-sc` | `@fontsource/wdxl-lubrifont-sc/400.css` | `"WDXL Lubrifont SC"` |
| BaoCanMou HuiTing | `@fontsource/baocanmou-huiting` | `@fontsource/baocanmou-huiting/400.css` | `"BaoCanMou HuiTing"` |
| Smiley Sans | `@fontsource/smiley-sans` | `@fontsource/smiley-sans/400-italic.css` | `"Smiley Sans"`（需 `font-style: italic`） |

## 5. 安装命令

以下用 npm；pnpm / yarn / bun 分别把 `npm install` 换成 `pnpm add` / `yarn add` / `bun add`。

### 5.1 一次装齐 12 个静态包

```bash
npm install \
  @fontsource/noto-sans-sc \
  @fontsource/noto-serif-sc \
  @fontsource/zcool-kuaile \
  @fontsource/ma-shan-zheng \
  @fontsource/zcool-qingke-huangyou \
  @fontsource/zcool-xiaowei \
  @fontsource/long-cang \
  @fontsource/zhi-mang-xing \
  @fontsource/liu-jian-mao-cao \
  @fontsource/wdxl-lubrifont-sc \
  @fontsource/baocanmou-huiting \
  @fontsource/smiley-sans
```

本项目已经安装了 `@fontsource/noto-serif-sc` 和 `@fontsource/noto-sans-sc`，需要换字体时只安装对应包即可。

### 5.2 两个可变字体包

只有 Noto Sans SC 和 Noto Serif SC 提供可变版本：

```bash
npm install @fontsource-variable/noto-sans-sc @fontsource-variable/noto-serif-sc
```

```css
@import '@fontsource-variable/noto-serif-sc';

.card-mark {
  font-family: "Noto Serif SC Variable", serif;
}
```

注意：可变包的字体族名是 `"Noto Serif SC Variable"` / `"Noto Sans SC Variable"`，比静态包多 ` Variable` 后缀，写错会回退到系统字体。

### 5.3 使用示例

```css
@import '@fontsource/ma-shan-zheng/400.css';

.card-mark {
  font-family: "Ma Shan Zheng", "Noto Serif SC", serif;
}
```

## 6. 本项目的接入注意事项

当前项目里，「孙」字水印和朱砂小印共用 `src/cards/inkArt.ts` 的 `drawMarks()`，字体栈写死为：

```ts
'700 ...px "Noto Serif SC", "Songti SC", serif'
```

- 浏览器端：`app/globals.css` 导入 `@fontsource/noto-serif-sc/400.css`、`600.css`、`700.css`，字体来自依赖包，没有项目内自带字体文件。
- 服务端出图：`lib/fonts.mjs` 从 `node_modules/@fontsource/noto-serif-sc/files/` 读取 `noto-serif-sc-chinese-simplified-700-normal.woff`，用 Node 内置 `zlib` 转成 TTF，再注册给 `@napi-rs/canvas`，保证导出 PNG 与预览字形一致。

因此换字体时分两种情况：

1. **只改网页预览**：安装对应静态包 → 在 `app/globals.css` 加 `@import` → 改 `drawMarks()` 的字体栈。
2. **导出 PNG 也要一致**：还必须在 `lib/fonts.mjs` 的 `packages` 列表里加入对应 `pkg` 和 `family`，否则服务端仍会注册 Noto Serif SC，导出结果与预览不一致。

建议继续使用静态包（如 `@fontsource/ma-shan-zheng`）而不是可变包，因为当前 `lib/fonts.mjs` 的 WOFF→TTF 流程是按静态 `chinese-simplified-<weight>-normal.woff` 文件设计的。

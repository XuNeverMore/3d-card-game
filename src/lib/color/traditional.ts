/**
 * 色板数据源：中国传统色 42 色（七类各 6 色）+ 常用基础色。
 * 色值取自公开传统色对照表，按色系分组；ColorPicker 直接消费。
 */

export interface ColorSwatch {
  name: string
  value: string
}

export interface SwatchGroup {
  id: string
  label: string
  colors: ColorSwatch[]
}

const C = (name: string, value: string): ColorSwatch => ({ name, value })

export const TRADITIONAL_GROUPS: SwatchGroup[] = [
  {
    id: 'red', label: '红', colors: [
      C('朱红', '#FF4C00'), C('朱砂', '#FF461F'), C('胭脂', '#9D2933'),
      C('绯红', '#C91F37'), C('大红', '#FF2121'), C('桃红', '#F47983'),
    ],
  },
  {
    id: 'yellow', label: '黄', colors: [
      C('明黄', '#FAD069'), C('姜黄', '#FFC773'), C('杏黄', '#FFA631'),
      C('橘黄', '#FF8936'), C('秋香', '#D9B611'), C('琥珀', '#CA6924'),
    ],
  },
  {
    id: 'green', label: '绿', colors: [
      C('墨绿', '#3F5B50'), C('松绿', '#057748'), C('竹青', '#789262'),
      C('柳绿', '#AFDD22'), C('豆绿', '#9ED048'), C('石绿', '#16A951'),
    ],
  },
  {
    id: 'blue', label: '青蓝', colors: [
      C('靛蓝', '#065279'), C('靛青', '#177CB0'), C('石青', '#1685A9'),
      C('天青', '#228FBD'), C('花青', '#003472'), C('月白', '#D6ECF0'),
    ],
  },
  {
    id: 'purple', label: '紫', colors: [
      C('紫檀', '#4C221B'), C('青莲', '#801DAE'), C('丁香', '#CCA4E3'),
      C('暮山紫', '#A4ABD6'), C('藕荷', '#E4C6D0'), C('酱紫', '#815476'),
    ],
  },
  {
    id: 'brown', label: '褐棕', colors: [
      C('赭石', '#9C5333'), C('檀色', '#B36D61'), C('栗色', '#60281E'),
      C('茶色', '#B35C44'), C('驼色', '#A88462'), C('玄色', '#622A1D'),
    ],
  },
  {
    id: 'neutral', label: '黑白灰', colors: [
      C('墨色', '#50616D'), C('乌黑', '#2C2C2C'), C('霜白', '#E9F1F6'),
      C('银灰', '#C0C4CC'), C('鸦青', '#424C50'), C('苍色', '#75878A'),
    ],
  },
]

export const BASIC_SWATCHES: ColorSwatch[] = [
  C('白', '#ffffff'), C('墨', '#0b0d13'), C('主题紫', '#7c6cff'), C('薄荷', '#35e0bf'),
  C('暖黄', '#ffca6b'), C('粉', '#ff6b8a'), C('天蓝', '#4cc9f0'), C('玫红', '#f72585'),
]

export const ALL_SWATCHES: ColorSwatch[] = [
  ...BASIC_SWATCHES,
  ...TRADITIONAL_GROUPS.flatMap((g) => g.colors),
]

export const TRADITIONAL_COUNT = TRADITIONAL_GROUPS.reduce((n, g) => n + g.colors.length, 0)

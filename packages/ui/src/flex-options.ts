const alignment = [
  ['flex-start', '起點', 'Start'],
  ['center', '置中', 'Center'],
  ['flex-end', '終點', 'End'],
] as const

export const flexDirectionChoices = [
  ['row', '橫向', 'Row'],
  ['column', '直向', 'Column'],
  ['row-reverse', '反向橫排', 'Reverse row'],
  ['column-reverse', '反向直排', 'Reverse column'],
] as const

export const flexWrapChoices = [
  ['nowrap', '不換行', 'No wrap'],
  ['wrap', '自動換行', 'Wrap'],
  ['wrap-reverse', '反向換行', 'Reverse wrap'],
] as const

export const flexMainAxisChoices = [
  ...alignment,
  ['space-between', '兩端對齊', 'Space between'],
  ['space-around', '項目兩側均分', 'Space around'],
  ['space-evenly', '全部間距相等', 'Space evenly'],
] as const

export const flexCrossAxisChoices = [
  ['stretch', '拉伸', 'Stretch'],
  ...alignment,
  ['baseline', '文字基線', 'Text baseline'],
] as const

export const flexLineAlignmentChoices = [
  ...alignment,
  ['stretch', '拉伸各行', 'Stretch lines'],
  ['space-between', '首末行靠齊兩端', 'Space between'],
  ['space-around', '每行兩側均分', 'Space around'],
  ['space-evenly', '各行與邊緣等距', 'Space evenly'],
] as const

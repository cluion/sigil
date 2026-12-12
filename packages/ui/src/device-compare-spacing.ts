export const compareSpacingProperties = [
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'row-gap',
  'column-gap',
] as const

export type CompareSpacingProperty = (typeof compareSpacingProperties)[number]
export type CompareSpacing = Partial<Record<CompareSpacingProperty, string>>

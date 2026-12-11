export const DATA_TABLE_SCROLL_HEIGHTS = ['240', '360', '480'] as const

const scrollWrapper = 'div[data-table-block="v1"]'
export const DATA_TABLE_FIXED_HEADER_SELECTOR = `${scrollWrapper}:is(${DATA_TABLE_SCROLL_HEIGHTS.map((height) => `[data-table-scroll-height="${height}"]`).join(',')})>table>thead`

/** Reader layout for scrollable tables created by the data-table block. */
// Reserve two pixels in the caption for fractional scroll offsets at the table edge.
export const DATA_TABLE_READER_CSS = `@layer sigil-data-table {
:where(div[data-table-block="v1"]:has(>table)){container-type:inline-size}
:where(div[data-table-block="v1"]>table>caption){position:sticky;inset-inline-start:0;inline-size:calc(100cqi - 2px);box-sizing:border-box}
:where(div[data-table-block="v1"]>table>:is(thead,tbody)>tr>:is(th,td):first-child:not(:last-child)){position:sticky;inset-inline-start:0;z-index:1;box-sizing:border-box;inline-size:min(6rem,29cqi);min-inline-size:min(6rem,29cqi);max-inline-size:min(6rem,29cqi);box-shadow:inset -1px 0 #94a3b8}
:where(div[data-table-block="v1"]>table>:is(thead,tbody)>tr>:is(th,td):not(:first-child)){min-inline-size:6.25rem;box-sizing:border-box}
@media screen {
${DATA_TABLE_SCROLL_HEIGHTS.map((height) => `:where(${scrollWrapper}[data-table-scroll-height="${height}"]){max-block-size:${height}px;overflow-y:auto}`).join('\n')}
:where(${DATA_TABLE_FIXED_HEADER_SELECTOR}){position:sticky;inset-block-start:0;z-index:2}
}
}`

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { DOMParser } from '@xmldom/xmldom'
import { strToU8, zipSync } from 'fflate'
import {
  inferRoles,
  openWorkbook,
  parseDelimited,
  readAllocation,
} from '../src/importer'

function fromText(text: string) {
  const grid = parseDelimited(text)
  return readAllocation(grid, inferRoles(grid))
}

describe('allocation spreadsheet import', () => {
  it('keeps leading zeros, quoted commas and address components', () => {
    const result = fromText(
      '\uFEFFStore ID,Store name,Address 1,City,State,ZIP,Poster,Notes\r\n007,"Food, Inc.",10 Bay Rd,Reno,NV,00120,3,check',
    )
    expect(result).toEqual({
      items: ['Poster'],
      stores: [
        {
          id: '007',
          name: 'Food, Inc.',
          address: '10 Bay Rd, Reno, NV 00120',
          quantities: { Poster: 3 },
        },
      ],
    })
  })
  it('accepts pasted TSV and keeps explicit zeros', () => {
    expect(
      fromText('Store #\tPoster\tCard\n0001\t0\t2').stores[0].quantities,
    ).toEqual({ Poster: 0, Card: 2 })
  })
  it('identifies the source cell for missing and invalid quantities', () => {
    expect(() => fromText('\nStore ID,Poster,Card\n01,2,')).toThrow(
      /C3 is blank/,
    )
    expect(() => fromText('Store ID,Poster\n01,1.5')).toThrow(/B2/)
    expect(() => fromText('Store ID,Poster\n01,1000001')).toThrow(/B2/)
  })
  it('validates duplicate and missing IDs, headers, and ragged rows', () => {
    expect(() => fromText('Store ID,Poster\n01,1\n01,2')).toThrow(
      /A3 repeats Store ID/,
    )
    expect(() => fromText('Store ID,Poster\n,1')).toThrow(/A2 is missing/)
    expect(() => fromText('Store ID,Poster,Poster\n01,1,2')).toThrow(
      /C1 repeats item/,
    )
    expect(() => fromText('Store ID,Poster\n01,1,2')).toThrow(/more fields/)
    expect(() => fromText('Store ID,\n01,3')).toThrow(
      /B1 needs an item heading/,
    )
  })
  it('can ignore extra columns and assign an unfamiliar ID label', () => {
    const grid = parseDelimited('Account,Salesperson,Card\n0002,Ana,0')
    expect(readAllocation(grid, ['id', 'ignore', 'item']).stores[0].id).toBe(
      '0002',
    )
    expect(() => readAllocation(grid, ['id', 'id', 'item'])).toThrow(
      /exactly one/,
    )
  })
  it('delegates domain limits and avoids reserved item keys', () => {
    expect(() => fromText('store,__proto__\n01,2')).toThrow(/reserved/)
    expect(() => fromText('store,Card\nconstructor,2')).toThrow(/reserved/)
  })
})

const mainNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const relNS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
function workbook(sheetData: string, extras: Record<string, string> = {}) {
  const sheet = (rows: string) =>
    `<worksheet xmlns="${mainNS}"><sheetData>${rows}</sheetData></worksheet>`
  const parts: Record<string, string> = {
    'xl/workbook.xml': `<workbook xmlns="${mainNS}" xmlns:r="${relNS}"><sheets><sheet name="Notes" r:id="r1"/><sheet name="Allocation" r:id="r2"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': `<sst xmlns="${mainNS}"><si><r><t>Store</t></r><r><t xml:space="preserve"> ID</t></r></si></sst>`,
    'xl/styles.xml': `<styleSheet xmlns="${mainNS}"><numFmts><numFmt numFmtId="164" formatCode="0000"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet(''),
    'xl/worksheets/sheet2.xml': sheet(
      `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>Poster</t></is></c></row>${sheetData}`,
    ),
    ...extras,
  }
  const bytes = zipSync(
    Object.fromEntries(
      Object.entries(parts).map(([path, xml]) => [path, strToU8(xml)]),
    ),
  )
  return Uint8Array.from(bytes).buffer
}

describe('XLSX workbook input', () => {
  beforeAll(() => vi.stubGlobal('DOMParser', DOMParser))
  afterAll(() => vi.unstubAllGlobals())

  it('selects the requested sheet and keeps formatted numeric IDs', async () => {
    const source = await openWorkbook(
      workbook(
        '<row r="4"><c r="A4" s="1"><v>7</v></c><c r="B4"><v>0</v></c></row>',
      ),
    )
    expect(source.sheets).toEqual(['Notes', 'Allocation'])
    expect(() => source.read(0)).toThrow(/header row/)
    const grid = source.read(1)
    expect(readAllocation(grid, inferRoles(grid)).stores[0]).toEqual({
      id: '0007',
      name: '',
      address: '',
      quantities: { Poster: 0 },
    })
  })
  it('rejects dates and cached formulas rather than converting their numeric representation', async () => {
    const formula = await openWorkbook(
      workbook(
        '<row r="3"><c r="A3" t="inlineStr"><is><t>001</t></is></c><c r="B3"><f>1+1</f><v>2</v></c></row>',
      ),
    )
    const grid = formula.read(1)
    expect(() => readAllocation(grid, inferRoles(grid))).toThrow(
      /B3 contains a formula/,
    )
    const dates = await openWorkbook(
      workbook(
        '<row r="8"><c r="A8" s="2"><v>46000</v></c><c r="B8"><v>5</v></c></row>',
      ),
    )
    const dateGrid = dates.read(1)
    expect(() => readAllocation(dateGrid, inferRoles(dateGrid))).toThrow(
      /A8 uses an unsupported/,
    )
  })
  it('rejects files with oversized expanded worksheet data', async () => {
    const data = workbook('', {
      'xl/worksheets/huge.xml': 'x'.repeat(16 * 1024 * 1024 + 1),
    })
    await expect(openWorkbook(data)).rejects.toThrow(/expanded workbook/)
  })
})

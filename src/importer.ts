import Papa from 'papaparse'
import { validateAllocation } from './domain'
import type { Allocation } from './types'

export const maxFileBytes = 5 * 1024 * 1024
const maxColumns = 240
const maxRows = 1001

export type Role =
  | 'id'
  | 'name'
  | 'address'
  | 'city'
  | 'region'
  | 'postal'
  | 'country'
  | 'item'
  | 'ignore'
interface SourceCell {
  text: string
  issue?: string
}
interface SourceRow {
  number: number
  cells: SourceCell[]
}
export interface Grid {
  headers: SourceCell[]
  headerRow: number
  rows: SourceRow[]
}
export interface SourceFile {
  sheets: string[]
  read: (index: number) => Grid
}

export const roles: { value: Role; label: string }[] = [
  { value: 'id', label: 'Store ID' },
  { value: 'name', label: 'Store name' },
  { value: 'item', label: 'Item quantity' },
  { value: 'address', label: 'Street address' },
  { value: 'city', label: 'City' },
  { value: 'region', label: 'State / region' },
  { value: 'postal', label: 'Postal code' },
  { value: 'country', label: 'Country' },
  { value: 'ignore', label: 'Ignore column' },
]

function columnName(index: number): string {
  let result = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    result = String.fromCharCode(65 + ((n - 1) % 26)) + result
  }
  return result
}

function buildGrid(rows: SourceRow[]): Grid {
  const occupied = rows.filter((row) =>
    row.cells.some((cell) => cell.text.trim() || cell.issue),
  )
  const [header, ...data] = occupied
  if (!header || !data.length)
    throw new Error(
      'Include a header row and at least one destination beneath it.',
    )
  if (occupied.length > maxRows)
    throw new Error('Choose a sheet with at most 1,000 destinations.')
  // Excel worksheets can have unused, formatted cells beyond the real data.
  const width = occupied.reduce(
    (max, row) => Math.max(max, row.cells.length),
    0,
  )
  if (width > maxColumns)
    throw new Error(
      'Use a sheet with at most 240 columns, including address fields.',
    )
  const headers = Array.from(
    { length: width },
    (_, i) => header.cells[i] ?? { text: '' },
  )
  return { headers, headerRow: header.number, rows: data }
}

export function parseDelimited(raw: string): Grid {
  if (raw.length > maxFileBytes)
    throw new Error('Use a spreadsheet smaller than 5 MB.')
  const text = raw.replace(/^\uFEFF/, '')
  const widths = [',', '\t'].map((delimiter) => ({
    delimiter,
    width:
      Papa.parse<string[]>(text, {
        delimiter,
        preview: 1,
        skipEmptyLines: 'greedy',
      }).data[0]?.length ?? 0,
  }))
  const delimiter = widths[1].width > widths[0].width ? '\t' : ','
  const rows: SourceRow[] = []
  let record = 0
  Papa.parse<string[]>(text, {
    delimiter,
    skipEmptyLines: false,
    step: (result) => {
      record += 1
      if (result.errors.length)
        throw new Error(
          `Check the quotation marks near record ${record}. ${result.errors[0].message}`,
        )
      const values = result.data
      if (!values.some((value) => value.trim())) return
      if (values.length > maxColumns)
        throw new Error(`Record ${record} exceeds the 240-column limit.`)
      if (rows.length >= maxRows)
        throw new Error('Choose a sheet with at most 1,000 destinations.')
      const width = rows[0]?.cells.length
      if (
        width &&
        values.length > width &&
        values.slice(width).some((value) => value.trim())
      ) {
        throw new Error(
          `Record ${record} has more fields than the header. Quote text containing delimiters or add the missing column heading.`,
        )
      }
      const cells = (width ? values.slice(0, width) : values).map((value) => ({
        text: value,
      }))
      rows.push({ number: record, cells })
    },
  })
  return buildGrid(rows)
}

function elements(node: Document | Element, name: string): Element[] {
  return Array.from(node.getElementsByTagNameNS('*', name))
}

function children(node: Element, name: string): Element[] {
  return Array.from(node.childNodes).filter(
    (child): child is Element =>
      child.nodeType === 1 && (child as Element).localName === name,
  )
}

function parseXml(bytes: Uint8Array, path: string): Document {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? 'utf-16be'
        : 'utf-8'
  const xml = new TextDecoder(encoding, { fatal: true }).decode(bytes)
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xml))
    throw new Error(
      'This workbook uses unsupported XML declarations. Export the allocation as CSV.',
    )
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (elements(doc, 'parsererror').length)
    throw new Error(
      `The workbook contains invalid XML in ${path}. Export a fresh copy.`,
    )
  return doc
}

async function workbookParts(
  bytes: ArrayBuffer,
): Promise<Map<string, Uint8Array>> {
  if (bytes.byteLength > maxFileBytes)
    throw new Error('Use a spreadsheet smaller than 5 MB.')
  const { Unzip, UnzipInflate } = await import('fflate')
  const parts = new Map<string, Uint8Array>()
  const partNames = new Set<string>()
  let total = 0
  let entries = 0
  const maxExpanded = 16 * 1024 * 1024
  const unzip = new Unzip((file) => {
    if (++entries > 1024)
      throw new Error(
        'The workbook contains too many files. Export only the allocation sheet as CSV.',
      )
    // Skip images, macros, cached printer settings and external-link data.
    if (
      !/^xl\/(?:[^/]+\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(
        file.name,
      )
    )
      return
    if (partNames.has(file.name))
      throw new Error('Duplicate workbook data was found. Save a fresh copy.')
    partNames.add(file.name)
    if ((file.originalSize ?? 0) > maxExpanded - total)
      throw new Error(
        'The expanded workbook exceeds 16 MB. Export a smaller allocation sheet.',
      )
    const chunks: Uint8Array[] = []
    let size = 0
    file.ondata = (err, chunk, final) => {
      if (err) throw err
      total += chunk.length
      if (total > maxExpanded)
        throw new Error(
          'The expanded workbook exceeds 16 MB. Export a smaller allocation sheet.',
        )
      size += chunk.length
      chunks.push(chunk)
      if (final) {
        const data = new Uint8Array(size)
        let pos = 0
        for (const part of chunks) {
          data.set(part, pos)
          pos += part.length
        }
        parts.set(file.name, data)
      }
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  const input = new Uint8Array(bytes)
  for (let offset = 0; offset < input.length; offset += 8192) {
    unzip.push(
      input.subarray(offset, offset + 8192),
      offset + 8192 >= input.length,
    )
  }
  return parts
}

function stringValue(node: Element): string {
  const direct = children(node, 't')
  const runs = children(node, 'r').flatMap((run) => children(run, 't'))
  return [...direct, ...runs].map((text) => text.textContent ?? '').join('')
}

function excelCell(
  cell: Element,
  strings: string[],
  formats: (string | undefined)[],
): SourceCell {
  const type = cell.getAttribute('t') || 'n'
  const raw = children(cell, 'v')[0]?.textContent ?? ''
  if (children(cell, 'f').length)
    return {
      text: 'Formula',
      issue:
        'contains a formula. Copy the column and paste values before importing.',
    }
  if (type === 'inlineStr')
    return { text: children(cell, 'is').map(stringValue).join('') }
  if (type === 's') {
    const value = /^\d+$/.test(raw) ? strings[Number(raw)] : undefined
    return value === undefined
      ? {
          text: '',
          issue: 'references missing workbook text. Save a fresh copy.',
        }
      : { text: value }
  }
  if (type === 'str') return { text: raw }
  if (type !== 'n')
    return {
      text: raw,
      issue:
        'contains an Excel date, boolean or error. Paste its displayed value as text, or ignore the column.',
    }
  if (!raw) return { text: '' }
  const number = Number(raw)
  const style = Number(cell.getAttribute('s') || 0)
  const format = formats[style]
  if (
    Number.isSafeInteger(number) &&
    number >= 0 &&
    format &&
    /^0+$/.test(format) &&
    format.length <= 200
  ) {
    return { text: String(number).padStart(format.length, '0') }
  }
  if (
    format === 'General' &&
    /^\d{1,10}(?:\.0+)?$/.test(raw) &&
    Number.isSafeInteger(number)
  )
    return { text: String(number) }
  return {
    text: raw,
    issue:
      'uses an unsupported numeric or date format. Paste its displayed value as text, or use a nonnegative whole number with General formatting.',
  }
}

function readWorksheet(
  doc: Document,
  strings: string[],
  formats: (string | undefined)[],
): Grid {
  const data = elements(doc, 'sheetData')[0]
  if (!data)
    throw new Error('This worksheet has no data. Choose a different sheet.')
  const rows: SourceRow[] = []
  let previousRow = 0
  for (const row of children(data, 'row')) {
    const number = Number(row.getAttribute('r') || previousRow + 1)
    if (!Number.isSafeInteger(number) || number <= previousRow)
      throw new Error('Worksheet rows are out of order. Save a fresh copy.')
    previousRow = number
    const cells: SourceCell[] = []
    let previousColumn = -1
    for (const cell of children(row, 'c')) {
      const ref = cell.getAttribute('r')
      const match = ref?.match(/^([A-Z]{1,3})([1-9][0-9]*)$/)
      if (ref && (!match || Number(match[2]) !== number))
        throw new Error(`Row ${number} contains an invalid cell reference.`)
      const col = match
        ? [...match[1]].reduce(
            (n, char) => n * 26 + char.charCodeAt(0) - 64,
            0,
          ) - 1
        : previousColumn + 1
      if (col <= previousColumn)
        throw new Error(
          `Worksheet row ${number} has duplicate or out-of-order cells.`,
        )
      previousColumn = col
      const value = excelCell(cell, strings, formats)
      if (value.text === '' && !value.issue) continue
      if (col >= maxColumns)
        throw new Error(
          `Worksheet row ${number} has data beyond column ${columnName(maxColumns - 1)}. Remove unrelated data, or choose another worksheet.`,
        )
      while (cells.length < col) cells.push({ text: '' })
      cells.push(value)
    }
    if (cells.length) rows.push({ number, cells })
    if (rows.length > maxRows)
      throw new Error('Choose a worksheet with at most 1,000 destinations.')
  }
  return buildGrid(rows)
}

export async function openWorkbook(bytes: ArrayBuffer): Promise<SourceFile> {
  const parts = await workbookParts(bytes)
  function xml(path: string) {
    const data = parts.get(path)
    if (!data)
      throw new Error(
        'The workbook is incomplete or encrypted. Save it as a standard .xlsx file or export a CSV.',
      )
    return parseXml(data, path)
  }
  const relationships = new Map(
    elements(xml('xl/_rels/workbook.xml.rels'), 'Relationship')
      .filter((rel) => rel.getAttribute('TargetMode') !== 'External')
      .map((rel) => {
        const target = rel.getAttribute('Target') || ''
        return [
          rel.getAttribute('Id'),
          target.startsWith('/')
            ? target.slice(1)
            : 'xl/' + target.replace(/^\.\//, ''),
        ]
      }),
  )
  const sheets = elements(xml('xl/workbook.xml'), 'sheet').flatMap((sheet) => {
    if (['hidden', 'veryHidden'].includes(sheet.getAttribute('state') ?? ''))
      return []
    const rel = Array.from(sheet.attributes).find(
      (attribute) => attribute.localName === 'id',
    )
    const path = relationships.get(rel?.value ?? '')
    const name = sheet.getAttribute('name')
    return name && path?.startsWith('xl/worksheets/') ? [{ name, path }] : []
  })
  if (!sheets.length)
    throw new Error('The workbook needs a visible data worksheet.')
  const strings = parts.has('xl/sharedStrings.xml')
    ? elements(xml('xl/sharedStrings.xml'), 'si').map(stringValue)
    : []
  let formats: (string | undefined)[] = ['General']
  if (parts.has('xl/styles.xml')) {
    const styles = xml('xl/styles.xml')
    const custom = new Map(
      elements(styles, 'numFmt').map((node) => [
        node.getAttribute('numFmtId'),
        node.getAttribute('formatCode') ?? undefined,
      ]),
    )
    const xfs = elements(styles, 'cellXfs')[0]
    if (xfs)
      formats = children(xfs, 'xf').map((xf) => {
        const id = xf.getAttribute('numFmtId') || '0'
        return id === '0' ? 'General' : id === '1' ? '0' : custom.get(id)
      })
  }
  return {
    sheets: sheets.map((sheet) => sheet.name),
    read: (index) => {
      const sheet = sheets[index]
      if (!sheet) throw new Error('Choose a worksheet from the list.')
      return readWorksheet(xml(sheet.path), strings, formats)
    },
  }
}

function guessRole(label: string): Role {
  const key = label
    .trim()
    .toLowerCase()
    .replace(/#/g, ' number ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (
    /^(id|code|no|number|(store|destination|location|branch|shop|site) (id|code|no|number|num))$/.test(
      key,
    )
  )
    return 'id'
  if (/^(name|(store|destination|location|branch|shop|site) name)$/.test(key))
    return 'name'
  if (
    /^((shipping|delivery|street|ship to) )?(address|address line)( ?[1-3])?$/.test(
      key,
    ) ||
    /^(street|street [1-3]|suite|ship to)$/.test(key)
  )
    return 'address'
  if (/^(city|town|shipping city)$/.test(key)) return 'city'
  if (/^(state|province|region|state province|shipping state)$/.test(key))
    return 'region'
  if (
    /^(zip|zip code|zipcode|postal|postal code|postcode|zip postal code|shipping zip)$/.test(
      key,
    )
  )
    return 'postal'
  if (/^(country|country code|shipping country)$/.test(key)) return 'country'
  if (
    /^(total|grand total|notes?|comments?|ship date|phone|e ?mail|contact|delivery instructions)$/.test(
      key,
    )
  )
    return 'ignore'
  if (/^(store|destination|location|branch|shop|site)$/.test(key)) return 'id'
  return 'item'
}

export function inferRoles(grid: Grid): Role[] {
  const suggested = grid.headers.map((col) => guessRole(col.text))
  const explicit = suggested.findIndex(
    (role, i) =>
      role === 'id' &&
      /id|code|number|#|no\b|num\b/i.test(grid.headers[i].text),
  )
  if (explicit >= 0) {
    return suggested.map((role, i) =>
      role === 'id' &&
      i !== explicit &&
      /^(store|destination|location|branch|shop|site)$/i.test(
        grid.headers[i].text.trim(),
      )
        ? 'name'
        : role,
    )
  }
  return suggested
}

function checkKey(text: string, cell: string) {
  if (
    text.length > 200 ||
    Object.hasOwn(Object.prototype, text) ||
    text === 'prototype' ||
    /\p{Cc}/u.test(text)
  ) {
    throw new Error(
      `${cell} contains a reserved name, control character, or more than 200 characters. Choose a different ID or item name.`,
    )
  }
}

export function readAllocation(grid: Grid, mapping: Role[]): Allocation {
  if (mapping.length !== grid.headers.length)
    throw new Error('Choose a role for each source column.')
  if (mapping.filter((role) => role === 'id').length !== 1)
    throw new Error('Assign exactly one column to Store ID.')
  const itemColumns = mapping.flatMap((role, i) => (role === 'item' ? [i] : []))
  if (!itemColumns.length)
    throw new Error('Assign at least one column to Item quantity.')
  for (const role of ['name', 'city', 'region', 'postal', 'country'] as const) {
    if (mapping.filter((value) => value === role).length > 1)
      throw new Error(
        `Assign only one column to ${roles.find((r) => r.value === role)?.label}.`,
      )
  }
  const items = itemColumns.map((i) => grid.headers[i].text.trim())
  const knownItems = new Set<string>()
  for (let j = 0; j < itemColumns.length; j++) {
    const i = itemColumns[j]
    const title = items[j]
    const cell = columnName(i) + grid.headerRow
    if (grid.headers[i].issue)
      throw new Error(`${cell} ${grid.headers[i].issue}`)
    if (!title)
      throw new Error(
        `${cell} needs an item heading. Name this column or choose Ignore column.`,
      )
    checkKey(title, cell)
    if (knownItems.has(title))
      throw new Error(
        `${cell} repeats item "${title}". Give each item a unique heading or ignore the extra column.`,
      )
    knownItems.add(title)
  }
  const storeIDs = new Map<string, number>()
  const stores = grid.rows.map((row) => {
    const get = (i: number) => row.cells[i]?.text.trim() ?? ''
    const field = (role: Role) => get(mapping.indexOf(role))
    const id = field('id')
    const idCell = columnName(mapping.indexOf('id')) + row.number
    mapping.forEach((role, i) => {
      if (role !== 'ignore' && row.cells[i]?.issue)
        throw new Error(`${columnName(i)}${row.number} ${row.cells[i].issue}`)
    })
    if (!id)
      throw new Error(
        `${idCell} is missing a Store ID. Complete this row or remove it from the source.`,
      )
    checkKey(id, idCell)
    if (storeIDs.has(id))
      throw new Error(
        `${idCell} repeats Store ID "${id}" from row ${storeIDs.get(id)}. Each destination needs its own ID.`,
      )
    storeIDs.set(id, row.number)
    const quantities = Object.fromEntries(
      itemColumns.map((i, j) => {
        const value = get(i)
        const cell = columnName(i) + row.number
        if (!value)
          throw new Error(
            `${cell} is blank for "${items[j]}" at ${id}. Enter 0 for none, or confirm the quantity.`,
          )
        if (!/^\d+$/.test(value) || Number(value) > 1_000_000)
          throw new Error(
            `${cell} for "${items[j]}" must be a whole number from 0 to 1,000,000.`,
          )
        return [items[j], Number(value)]
      }),
    )
    const streets = mapping.flatMap((role, i) =>
      role === 'address' && get(i) ? [get(i)] : [],
    )
    const regionPostal = [field('region'), field('postal')]
      .filter(Boolean)
      .join(' ')
    const address = [...streets, field('city'), regionPostal, field('country')]
      .filter(Boolean)
      .join(', ')
    const name = field('name')
    if (name.length > 400)
      throw new Error(
        `${columnName(mapping.indexOf('name'))}${row.number} exceeds the 400-character store name limit.`,
      )
    if (address.length > 1000)
      throw new Error(
        `The address for row ${row.number} exceeds 1,000 characters.`,
      )
    return { id, name, address, quantities }
  })
  return validateAllocation({ items, stores })
}

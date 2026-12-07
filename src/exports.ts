import { strToU8, zipSync } from 'fflate'
import { diffAllocations } from './domain'
import type {
  Allocation,
  Campaign,
  Destination,
  Release,
  StoreChange,
} from './types'

export interface ReleasePacket {
  title: string
  demo: boolean
  historical: boolean
  release: Release
  previous?: Release
  changes: StoreChange[]
  totals: { before: number; after: number; added: number; removed: number }
  items: {
    item: string
    before: number
    after: number
    added: number
    removed: number
    state: 'current' | 'new' | 'retired'
  }[]
}

function itemTotals(allocation?: Allocation) {
  const totals = new Map<string, number>()
  if (!allocation) return totals
  for (const item of allocation.items) {
    let total = 0
    for (const store of allocation.stores) total += store.quantities[item]
    totals.set(item, total)
  }
  return totals
}

export function buildReleasePacket(
  campaign: Campaign,
  number = campaign.releases.at(-1)?.number,
): ReleasePacket {
  const index = campaign.releases.findIndex(
    (release) => release.number === number,
  )
  if (index === -1) throw new Error('Select an issued release first.')
  const release = campaign.releases[index]
  const previous = campaign.releases[index - 1]
  const before = itemTotals(previous?.allocation)
  const after = itemTotals(release.allocation)
  const changes = previous
    ? diffAllocations(previous.allocation, release.allocation)
    : []
  const added = new Map<string, number>()
  const removed = new Map<string, number>()
  for (const change of changes) {
    for (const line of change.lines) {
      const delta = line.after - line.before
      const amounts = delta > 0 ? added : removed
      amounts.set(line.item, (amounts.get(line.item) ?? 0) + Math.abs(delta))
    }
  }
  const items: ReleasePacket['items'] = [
    ...new Set([...after.keys(), ...before.keys()]),
  ].map((item) => ({
    item,
    before: before.get(item) ?? 0,
    after: after.get(item) ?? 0,
    added: previous ? (added.get(item) ?? 0) : (after.get(item) ?? 0),
    removed: removed.get(item) ?? 0,
    state: !after.has(item)
      ? 'retired'
      : previous && !before.has(item)
        ? 'new'
        : 'current',
  }))
  const totals = { before: 0, after: 0, added: 0, removed: 0 }
  for (const item of items) {
    totals.before += item.before
    totals.after += item.after
    totals.added += item.added
    totals.removed += item.removed
  }
  return {
    title: campaign.title,
    demo: campaign.demo,
    historical: index < campaign.releases.length - 1,
    release,
    previous,
    changes,
    totals,
    items,
  }
}

export function exportStem(title: string) {
  const stem = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .slice(0, 64)
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  return 'collatebench-' + (stem || 'campaign')
}

function escape(value: string | number) {
  return String(value).replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!,
  )
}

type Cell = string | number

function csvCell(value: Cell) {
  if (typeof value === 'number') return String(value)
  // Spreadsheet apps can execute quoted text beginning with an operator.
  const guarded =
    /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]/u.test(value) || /^[\t\r\n]/.test(value)
      ? "'" + value
      : value
  return '"' + guarded.replaceAll('"', '""') + '"'
}

function csvRow(cells: Cell[]) {
  return cells.map(csvCell).join(',') + '\r\n'
}

function signed(delta: number) {
  return delta > 0 ? '+' + delta : String(delta)
}

function pieceCount(store?: Destination) {
  return Object.values(store?.quantities ?? {}).reduce(
    (sum, value) => sum + value,
    0,
  )
}

// Bound generated documents as they grow, including when source text expands after escaping.
const maxCharacters = 24_000_000
class OutputText {
  private chunks: string[] = []
  private size = 0
  add(chunk: string) {
    this.size += chunk.length
    if (this.size > maxCharacters)
      throw new Error(
        'This document exceeds the 24-million-character export limit. Download the allocation CSV for this release.',
      )
    this.chunks.push(chunk)
  }
  finish() {
    return this.chunks.join('')
  }
}

const pageStyle = `
*{box-sizing:border-box}body{margin:0;color:#242724;background:#eceee9;font-family:Arial,Helvetica,sans-serif;font-size:11pt}
.tip{max-width:850px;margin:12px auto;padding:12px 20px;background:#242724;color:white}
.sheet{max-width:850px;margin:15px auto;padding:32px;background:white}
header{border-top:4px solid #222;border-bottom:1px solid #777;padding:12px 0;overflow-wrap:anywhere}
.kicker{font-size:9pt;font-weight:bold;letter-spacing:.08em;text-transform:uppercase}.meta{font-size:9pt;color:#444}
h1{font-size:22pt;margin:6px 0}h2{font-size:15pt;margin:12px 0 4px}p{margin:6px 0}
.address,.details{white-space:pre-line;overflow-wrap:anywhere}.instruction{font-weight:bold;border-left:4px solid #333;padding-left:10px}
table{width:100%;margin:16px 0;border-collapse:collapse;table-layout:auto}th,td{text-align:left;padding:6px 5px;border-bottom:1px solid #aaa;overflow-wrap:anywhere}th{border-top:2px solid #555;font-size:9pt}
.number{text-align:right;white-space:nowrap}.check{width:2em;text-align:center}.box{display:inline-block;width:10pt;height:10pt;border:1pt solid #222}
.total{border-top:2px solid #555;padding:8px 0;font-weight:bold}.sign{margin:24px 0 6px}.pair{display:flex;gap:16px}.pair>div{flex:1;min-width:0}
@page{margin:.55in}@media print{body{background:white}.tip{display:none}.sheet{max-width:none;margin:0;padding:0;break-before:page}.sheet:first-of-type{break-before:auto}thead{display:table-header-group}tr,.sign,.total,.instruction{break-inside:avoid}h1,h2{break-after:avoid}}
`
function documentStart(packet: ReleasePacket, kind: string) {
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>' +
    escape(packet.title) +
    ' · R' +
    packet.release.number +
    ' · ' +
    escape(kind) +
    '</title><style>' +
    pageStyle +
    '</style></head><body><aside class="tip">Use your browser’s Print command to print these sheets or save a PDF.</aside><main>'
  )
}
function sheetHeader(packet: ReleasePacket, kind: string, heading: string) {
  return (
    '<header><div class="kicker">Collatebench · ' +
    escape(kind) +
    (packet.historical ? ' · Historical release' : '') +
    (packet.demo ? ' · Fictional sample' : '') +
    '</div><h1>' +
    escape(heading) +
    '</h1><p>' +
    escape(packet.title) +
    ' · Release ' +
    packet.release.number +
    '</p><p class="meta">Issued ' +
    escape(packet.release.issuedAt) +
    ' · ' +
    escape(packet.release.source) +
    '</p></header>'
  )
}
function identity(store: Destination) {
  return (
    '<strong>Store ' +
    escape(store.id) +
    '</strong><div class="details">' +
    escape(store.name) +
    '</div><div class="address">' +
    (store.address ? escape(store.address) : 'Address not supplied') +
    '</div>'
  )
}
function tableContext(
  packet: ReleasePacket,
  id: string,
  columns: number,
  label: string,
) {
  return (
    '<tr><th colspan="' +
    columns +
    '">' +
    escape(packet.title) +
    ' · R' +
    packet.release.number +
    ' · Store ' +
    escape(id) +
    ' · ' +
    label +
    (packet.historical ? ' · Historical release' : '') +
    '</th></tr>'
  )
}
const checkbox =
  '<td class="check"><span class="box" role="img" aria-label="Check when complete"></span></td>'
const signoff =
  '<p class="sign">Checked by ________________________ &nbsp; Date __________________</p>'
const docEnd = '</main></body></html>'

export function packingHtml(packet: ReleasePacket) {
  const output = new OutputText()
  output.add(documentStart(packet, 'Packing slips'))
  for (const store of packet.release.allocation.stores) {
    output.add(
      '<section class="sheet">' +
        sheetHeader(packet, 'Full packing slip', 'Store ' + store.id) +
        '<h2>' +
        escape(store.name) +
        '</h2><p class="address">' +
        (store.address ? escape(store.address) : 'Address not supplied') +
        '</p><p class="instruction">Full kit quantities for this release.</p><table><thead>' +
        tableContext(packet, store.id, 3, 'Full kit') +
        '<tr><th>Check</th><th>Item</th><th class="number">Pack quantity</th></tr></thead><tbody>',
    )
    const count = pieceCount(store)
    for (const item of packet.release.allocation.items) {
      const qty = store.quantities[item]
      if (qty > 0)
        output.add(
          '<tr>' +
            checkbox +
            '<td>' +
            escape(item) +
            '</td><td class="number">' +
            qty +
            '</td></tr>',
        )
    }
    if (!count)
      output.add(
        '<tr><td colspan="3">No pieces allocated to this destination.</td></tr>',
      )
    output.add(
      '</tbody></table><p class="total">Full kit total · ' +
        count +
        ' pieces</p>' +
        signoff +
        '</section>',
    )
  }
  output.add(docEnd)
  return output.finish()
}

function storeAction(change: StoreChange) {
  if (change.kind === 'added') return 'CREATE KIT'
  if (change.kind === 'removed') return 'HOLD / WITHDRAW KIT'
  return change.detailsChanged ? 'VERIFY / UPDATE DESTINATION' : 'ADJUST KIT'
}
function actionText(change: StoreChange) {
  if (change.kind === 'added')
    return 'Create a kit for this destination using the quantities below.'
  if (change.kind === 'removed')
    return 'Hold dispatch and withdraw this destination’s kit. Return any pieces already staged for it. If dispatched, contact the job lead.'
  if (change.detailsChanged)
    return 'Verify the updated destination details and replace any superseded packing slip or address label.'
  return 'Adjust the prior kit by the signed quantities below.'
}
function lineAction(change: StoreChange, before: number, after: number) {
  const delta = after - before
  if (delta > 0) return 'Add ' + delta
  return (change.kind === 'removed' ? 'Return ' : 'Remove ') + Math.abs(delta)
}

export function correctionsHtml(packet: ReleasePacket) {
  const output = new OutputText()
  output.add(documentStart(packet, 'Correction slips'))
  if (!packet.previous || !packet.changes.length) {
    output.add(
      '<section class="sheet">' +
        sheetHeader(
          packet,
          'Correction slips',
          packet.previous ? 'No affected destinations' : 'Initial allocation',
        ) +
        '<p>' +
        (packet.previous
          ? 'No destination quantities or details changed.'
          : 'Use the full packing slips to build the first release.') +
        '</p></section>',
    )
  }
  for (const change of packet.changes) {
    const store = (change.after ?? change.before)!
    output.add(
      '<section class="sheet">' +
        sheetHeader(
          packet,
          'Correction slip',
          'Store ' + store.id + ' · ' + storeAction(change),
        ) +
        '<p>Release ' +
        packet.previous!.number +
        ' → ' +
        packet.release.number +
        '</p><p class="instruction">' +
        actionText(change) +
        '</p>',
    )
    if (change.detailsChanged && change.before && change.after) {
      output.add(
        '<div class="pair"><div><h2>Previous destination</h2>' +
          identity(change.before) +
          '</div><div><h2>Updated destination</h2>' +
          identity(change.after) +
          '</div></div>',
      )
    } else {
      output.add(identity(store))
    }
    if (change.lines.length) {
      output.add(
        '<table><thead>' +
          tableContext(packet, store.id, 6, 'Correction') +
          '<tr><th>Check</th><th>Item</th><th class="number">Previous</th><th class="number">Revised</th><th class="number">Change</th><th>Action</th></tr></thead><tbody>',
      )
      for (const line of change.lines) {
        output.add(
          '<tr>' +
            checkbox +
            '<td>' +
            escape(line.item) +
            '</td><td class="number">' +
            line.before +
            '</td><td class="number">' +
            line.after +
            '</td><td class="number">' +
            signed(line.after - line.before) +
            '</td><td>' +
            lineAction(change, line.before, line.after) +
            '</td></tr>',
        )
      }
      output.add('</tbody></table>')
    } else output.add('<p>No quantity adjustments.</p>')
    output.add(
      '<p class="total">Full kit total · ' +
        pieceCount(change.before) +
        ' previous → ' +
        pieceCount(change.after) +
        ' revised pieces</p><p class="meta">Compare actual contents with the prior kit before applying changes.</p>' +
        signoff +
        '</section>',
    )
  }
  output.add(docEnd)
  return output.finish()
}

export function allocationCsv(packet: ReleasePacket) {
  const { items, stores } = packet.release.allocation
  const output = new OutputText()
  output.add('\uFEFF' + csvRow(['store_id', 'name', 'address', ...items]))
  for (const store of stores)
    output.add(
      csvRow([
        store.id,
        store.name,
        store.address,
        ...items.map((item) => store.quantities[item]),
      ]),
    )
  return output.finish()
}

export function changesCsv(packet: ReleasePacket) {
  const output = new OutputText()
  output.add(
    '\uFEFF' +
      csvRow([
        'from_release',
        'to_release',
        'store_id',
        'action',
        'instruction',
        'item',
        'previous_qty',
        'revised_qty',
        'signed_delta',
        'previous_name',
        'previous_address',
        'revised_name',
        'revised_address',
      ]),
  )
  for (const change of packet.changes) {
    const id = [packet.previous!.number, packet.release.number, change.id]
    output.add(
      csvRow([
        ...id,
        storeAction(change),
        actionText(change),
        '',
        '',
        '',
        '',
        change.before?.name ?? '',
        change.before?.address ?? '',
        change.after?.name ?? '',
        change.after?.address ?? '',
      ]),
    )
    for (const line of change.lines) {
      const action =
        line.after > line.before
          ? 'ADD'
          : change.kind === 'removed'
            ? 'RETURN'
            : 'REMOVE'
      // Numeric fields are trusted integers. Keep a literal positive sign for operators reading raw CSV.
      const delta = line.after - line.before
      output.add(
        [
          ...id,
          action,
          lineAction(change, line.before, line.after),
          line.item,
          line.before,
          line.after,
        ]
          .map(csvCell)
          .join(',') +
          ',' +
          signed(delta) +
          ',,,,\r\n',
      )
    }
  }
  return output.finish()
}

export function reconciliationCsv(packet: ReleasePacket) {
  const output = new OutputText()
  output.add(
    '\uFEFF' +
      csvRow([
        'from_release',
        'to_release',
        'row',
        'item',
        'item_status',
        'previous_pieces',
        'added_pieces',
        'removed_pieces',
        'revised_pieces',
        'net_change',
      ]),
  )
  const prefix = [packet.previous?.number ?? '', packet.release.number]
  for (const item of packet.items) {
    output.add(
      csvRow([
        ...prefix,
        'ITEM',
        item.item,
        item.state,
        item.before,
        item.added,
        item.removed,
        item.after,
        item.after - item.before,
      ]),
    )
  }
  const t = packet.totals
  output.add(
    csvRow([
      ...prefix,
      'TOTAL',
      '',
      '',
      t.before,
      t.added,
      t.removed,
      t.after,
      t.after - t.before,
    ]),
  )
  return output.finish()
}

export function reconciliationHtml(packet: ReleasePacket) {
  const t = packet.totals
  const output = new OutputText()
  output.add(
    documentStart(packet, 'Reconciliation') +
      '<section class="sheet">' +
      sheetHeader(packet, 'Reconciliation', 'Release totals') +
      '<p>' +
      (packet.previous
        ? 'Compared with release ' +
          packet.previous.number +
          ' · ' +
          packet.changes.length +
          ' affected destinations'
        : 'First release · initial allocation') +
      '</p><p>' +
      packet.release.allocation.stores.length +
      ' destinations · ' +
      packet.release.allocation.items.length +
      ' items · ' +
      t.after +
      ' allocated pieces</p>' +
      '<table><thead><tr><th>Item</th><th>Item status</th><th class="number">Previous</th><th class="number">Add</th><th class="number">Remove</th><th class="number">Revised</th></tr></thead><tbody>',
  )
  for (const item of packet.items) {
    output.add(
      '<tr><td>' +
        escape(item.item) +
        '</td><td>' +
        item.state +
        '</td>' +
        [item.before, item.added, item.removed, item.after]
          .map((n) => '<td class="number">' + n + '</td>')
          .join('') +
        '</tr>',
    )
  }
  output.add(
    '</tbody></table><p class="total">Reconciliation · ' +
      t.before +
      ' previous + ' +
      t.added +
      ' added − ' +
      t.removed +
      ' removed = ' +
      t.after +
      ' revised pieces</p></section>' +
      docEnd,
  )
  return output.finish()
}

export function campaignBackup(campaign: Campaign) {
  return JSON.stringify(campaign)
}

export function packetZip(packet: ReleasePacket) {
  const entries: Record<string, Uint8Array> = {}
  let size = 0
  function append(name: string, text: string) {
    const bytes = strToU8(text)
    size += bytes.length
    if (size > 48 * 1024 * 1024)
      throw new Error(
        'This release exceeds the 48 MiB ZIP limit. Download the individual documents instead.',
      )
    entries[name] = bytes
  }
  append('packing-slips.html', packingHtml(packet))
  append('reconciliation.html', reconciliationHtml(packet))
  append('allocation.csv', allocationCsv(packet))
  append('reconciliation.csv', reconciliationCsv(packet))
  if (packet.previous) {
    append('correction-slips.html', correctionsHtml(packet))
    append('changes.csv', changesCsv(packet))
  }
  append(
    'release.txt',
    [
      packet.title + (packet.demo ? ' (fictional sample)' : ''),
      'Release ' +
        packet.release.number +
        (packet.historical ? ' (historical)' : ''),
      'Issued ' + packet.release.issuedAt,
      'Source: ' + packet.release.source,
      packet.previous
        ? 'Corrections against release ' + packet.previous.number
        : 'Initial allocation.',
      'Full packing slips describe the entire revised kit. Correction slips list changes to a kit prepared under the previous release.',
      'These records describe an allocation. Confirm physical packing and dispatch separately.',
      'Print the HTML files from your browser. Import CSV identifiers as text to keep leading zeros. A leading apostrophe protects spreadsheet text that resembles a formula.',
    ].join('\n'),
  )
  return zipSync(entries, { level: 1 })
}

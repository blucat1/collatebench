import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import Papa from 'papaparse'
import { parseBackup } from '../src/domain'
import {
  allocationCsv,
  buildReleasePacket,
  campaignBackup,
  changesCsv,
  correctionsHtml,
  exportStem,
  packetZip,
  packingHtml,
  reconciliationCsv,
  reconciliationHtml,
} from '../src/exports'
import type { Campaign, Destination } from '../src/types'

function destination(
  id: string,
  poster: number,
  card: number,
  address = '5 West St',
): Destination {
  return { id, name: 'Shop ' + id, address, quantities: { poster, card } }
}

function campaign(): Campaign {
  const original = [
    destination('001', 5, 2),
    destination('0', 0, 3),
    destination('003', 2, 0),
    destination('same', 1, 1),
    destination('address-only', 4, 0),
  ]
  const revised = [
    destination('001', 3, 6, '6 Éléphant St'),
    destination('0', 0, 3),
    destination('new', 4, 0),
    destination('same', 1, 1),
    destination('address-only', 4, 0, '7 New'),
    destination('zero-kit', 0, 0),
  ]
  return {
    schema: 1,
    title: 'Field / Trial',
    demo: true,
    releases: [
      {
        number: 1,
        issuedAt: '2026-10-01T00:00:00Z',
        source: 'matrix-1.csv',
        allocation: { items: ['poster', 'card'], stores: original },
      },
      {
        number: 2,
        issuedAt: '2026-10-02T00:00:00Z',
        source: 'matrix-2.csv',
        allocation: { items: ['poster', 'card'], stores: revised },
      },
    ],
    status: Object.fromEntries(revised.map((store) => [store.id, 'open'])),
  }
}
const rows = (text: string) =>
  Papa.parse<string[]>(text, { skipEmptyLines: true }).data
const sections = (text: string) =>
  (text.match(/<section class="sheet">/g) ?? []).length

describe('release packet outputs', () => {
  it('reconciles gross additions and removals independently of unchanged item totals', () => {
    const packet = buildReleasePacket(campaign())
    expect(packet.totals).toEqual({
      before: 18,
      after: 22,
      added: 8,
      removed: 4,
    })
    expect(packet.items[0]).toMatchObject({
      item: 'poster',
      before: 12,
      after: 12,
      added: 4,
      removed: 4,
    })
    expect(packet.changes.map((change) => change.id)).toEqual([
      '001',
      'new',
      'address-only',
      'zero-kit',
      '003',
    ])
    expect(rows(reconciliationCsv(packet)).at(-1)).toEqual([
      '1',
      '2',
      'TOTAL',
      '',
      '',
      '18',
      '8',
      '4',
      '22',
      '4',
    ])
    expect(reconciliationHtml(packet)).toContain(
      '18 previous + 8 added − 4 removed = 22 revised pieces',
    )
    expect(rows(allocationCsv(packet)).find((row) => row[0] === '0')).toEqual([
      '0',
      'Shop 0',
      '5 West St',
      '0',
      '3',
    ])
    expect(rows(allocationCsv(packet))[1][0]).toBe('001')
  })
  it('preserves full, zero and amended kits and targeted instruction signoffs', () => {
    const packet = buildReleasePacket(campaign())
    const full = packingHtml(packet)
    expect(sections(full)).toBe(6)
    expect(full).toContain('Full kit total · 9 pieces')
    expect(full).toContain('R2 · Store 001 · Full kit</th></tr>')
    expect(full).toContain('No pieces allocated to this destination.')
    expect(full).not.toContain('Shop 003')
    const corrections = correctionsHtml(packet)
    expect(sections(corrections)).toBe(5)
    for (const text of [
      'HOLD / WITHDRAW KIT',
      'Return 2',
      'CREATE KIT',
      'Add 4',
      'Remove 2',
      'VERIFY / UPDATE DESTINATION',
      '6 Éléphant St',
      '7 New',
      '5 West St',
      'Full kit total · 7 previous → 9 revised pieces',
      'No quantity adjustments.',
    ])
      expect(corrections).toContain(text)
    expect(corrections).not.toContain('Shop same')
    const changed = rows(changesCsv(packet))
    expect(changed.every((row) => row.length === 13)).toBe(true)
    expect(
      changed.find((row) => row[2] === '001' && row[3] === 'ADD')?.slice(4, 9),
    ).toEqual(['Add 4', 'card', '2', '6', '+4'])
    expect(
      changed
        .find((row) => row[2] === '003' && row[3] === 'RETURN')
        ?.slice(4, 9),
    ).toEqual(['Return 2', 'poster', '2', '0', '-2'])
    expect(changed.find((row) => row[2] === 'address-only')?.slice(9)).toEqual([
      'Shop address-only',
      '5 West St',
      'Shop address-only',
      '7 New',
    ])
  })
  it('exports the selected historical release and only applicable packet entries', () => {
    const c = campaign()
    const first = buildReleasePacket(c, 1)
    expect(first.totals).toEqual({
      before: 0,
      after: 18,
      added: 18,
      removed: 0,
    })
    expect(first.previous).toBeUndefined()
    expect(packingHtml(first)).toContain('Historical release')
    expect(first.changes).toHaveLength(0)
    expect(() => buildReleasePacket(c, 7)).toThrow(/issued release/)
    const firstZip = unzipSync(packetZip(first))
    expect(Object.keys(firstZip).sort()).toEqual([
      'allocation.csv',
      'packing-slips.html',
      'reconciliation.csv',
      'reconciliation.html',
      'release.txt',
    ])
    for (const value of Object.values(firstZip))
      expect(strFromU8(value)).not.toContain('6 Éléphant')
    const zip = unzipSync(packetZip(buildReleasePacket(c)))
    expect(Object.keys(zip)).toEqual(
      expect.arrayContaining(['changes.csv', 'correction-slips.html']),
    )
    expect(strFromU8(zip['correction-slips.html'])).toContain('6 Éléphant')
    expect(parseBackup(campaignBackup(c))).toEqual(c)
  })
  it('escapes HTML and CSV cells, guards formula text, and produces safe filenames', () => {
    const c = campaign()
    const store = c.releases[1].allocation.stores[0]
    c.title = '../../../CON/<>'
    store.name = '  =HYPERLINK("example")'
    store.address = '住所, ""北""\n<img src=x onerror=alert(1)>'
    c.releases[1].source = '</title><script>alert(1)</script>'
    const packet = buildReleasePacket(c)
    const output = packingHtml(packet)
    expect(output).toContain('住所, &quot;&quot;北&quot;&quot;')
    expect(output).toContain('&lt;img')
    expect(output).not.toMatch(/<script|<img/i)
    expect(rows(allocationCsv(packet))[1].slice(0, 3)).toEqual([
      store.id,
      "'" + store.name,
      store.address,
    ])
    expect(
      rows(changesCsv(packet)).some((row) => row.includes("'" + store.name)),
    ).toBe(true)
    expect(exportStem(c.title)).toBe('collatebench-con')
    expect(exportStem('東京')).toBe('collatebench-campaign')
  })
  it('reconciles retired and new item columns even if never allocated', () => {
    const c = campaign()
    const b = c.releases[0].allocation
    const a = c.releases[1].allocation
    b.items.push('retired', 'spare')
    b.stores.forEach((store) => {
      store.quantities.retired = 2
      store.quantities.spare = 0
    })
    a.items.push('flyer')
    a.stores.forEach((store) => {
      store.quantities.flyer = 0
    })
    const packet = buildReleasePacket(c)
    expect(packet.items.find((item) => item.item === 'retired')).toMatchObject({
      state: 'retired',
      before: 10,
      after: 0,
      removed: 10,
    })
    expect(packet.items.find((item) => item.item === 'spare')).toMatchObject({
      state: 'retired',
      removed: 0,
    })
    expect(packet.items.find((item) => item.item === 'flyer')).toMatchObject({
      state: 'new',
      added: 0,
    })
  })
  it('handles a 300-store, 90-item rollout without expanding piece counts into repeated rows', () => {
    const c = campaign()
    const items = Array.from({ length: 90 }, (_, i) => 'Item ' + i)
    const quantities = Object.fromEntries(items.map((item) => [item, 10]))
    c.releases = [c.releases[0]]
    c.releases[0].allocation = {
      items,
      stores: Array.from({ length: 300 }, (_, i) => ({
        id: String(i).padStart(3, '0'),
        name: 'Store ' + i,
        address: 'Tokyo',
        quantities,
      })),
    }
    const packet = buildReleasePacket(c)
    expect(packet.totals.after).toBe(270000)
    expect(packet.items.every((item) => item.after === 3000)).toBe(true)
    const zip = unzipSync(packetZip(packet))
    const full = strFromU8(zip['packing-slips.html'])
    expect(sections(full)).toBe(300)
    expect(full.match(/Check when complete/g)).toHaveLength(27000)
    expect(rows(strFromU8(zip['allocation.csv']))).toHaveLength(301)
  })
})

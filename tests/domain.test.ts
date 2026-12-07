import { describe, expect, it } from 'vitest'
import {
  diffAllocations,
  issueRelease,
  parseBackup,
  validateAllocation,
} from '../src/domain'
import type { Allocation, Campaign, Destination } from '../src/types'

const time = '2026-12-01T16:00:00.000Z'

function store(
  id: string,
  quantities: Record<string, number>,
  address = '',
): Destination {
  return { id, name: id, address, quantities }
}

function allocation(...stores: Destination[]): Allocation {
  return { items: ['Poster', 'Flyer'], stores }
}

function start(matrix: Allocation): Campaign {
  const campaign: Campaign = {
    schema: 1,
    title: 'Retail launch',
    demo: false,
    releases: [],
    status: {},
  }
  return issueRelease(
    campaign,
    { source: 'approved.csv', allocation: matrix },
    time,
  )
}

const approved = allocation(
  store('001', { Poster: 1, Flyer: 4 }),
  store('002', { Flyer: 3, Poster: 0 }),
  store('003', { Poster: 0, Flyer: 0 }),
  store('004', { Poster: 2, Flyer: 1 }),
)

describe('allocation revisions', () => {
  it('compares by exact store and item IDs and keeps removals distinct from requests for zero', () => {
    const revised = allocation(
      store('001', { Poster: 0, Flyer: 4 }),
      store('002', { Flyer: 3, Poster: 0 }),
      store('005', { Poster: 0, Flyer: 0 }),
    )
    const changes = diffAllocations(approved, revised)
    expect(
      changes.map((change) => [change.id, change.kind, change.lines]),
    ).toEqual([
      ['001', 'modified', [{ item: 'Poster', before: 1, after: 0 }]],
      ['005', 'added', []],
      ['003', 'removed', []],
      [
        '004',
        'removed',
        [
          { item: 'Poster', before: 2, after: 0 },
          { item: 'Flyer', before: 1, after: 0 },
        ],
      ],
    ])
    expect(changes[0].after?.id).toBe('001')
    expect(changes[2].after).toBeUndefined()
  })

  it('shows a changed address without inventing any quantity changes', () => {
    const revised = allocation(
      ...approved.stores.map((s) =>
        s.id === '002' ? { ...s, address: 'New receiving dock' } : s,
      ),
    )
    expect(diffAllocations(approved, revised)).toMatchObject([
      { id: '002', kind: 'modified', detailsChanged: true, lines: [] },
    ])
  })

  it('keeps release snapshots independent and reopens only changed packed boxes', () => {
    const last = start(approved)
    last.status = {
      '001': 'packed',
      '002': 'packed',
      '003': 'recheck',
      '004': 'open',
    }
    const untouched = JSON.stringify(last)
    const revised = allocation(
      store('001', { Poster: 0, Flyer: 4 }),
      store('002', { Flyer: 3, Poster: 0 }),
      store('003', { Poster: 1, Flyer: 0 }),
      store('005', { Poster: 0, Flyer: 0 }),
    )
    const next = issueRelease(
      last,
      { allocation: revised, source: 'revised.csv' },
      time,
    )
    expect(next.status).toEqual({
      '001': 'recheck',
      '002': 'packed',
      '003': 'recheck',
      '005': 'open',
    })
    expect(next.releases.map((r) => r.number)).toEqual([1, 2])
    expect(JSON.stringify(last)).toBe(untouched)
    revised.stores[0].quantities.Poster = 99
    last.releases[0].allocation.stores[0].quantities.Poster = 88
    expect(
      next.releases.map((r) => r.allocation.stores[0].quantities.Poster),
    ).toEqual([1, 0])
  })

  it('rejects identical content including reordered stores and items', () => {
    const reordered = {
      items: [...approved.items].reverse(),
      stores: [...approved.stores].reverse(),
    }
    expect(diffAllocations(approved, reordered)).toEqual([])
    expect(() =>
      issueRelease(start(approved), {
        allocation: reordered,
        source: 'different-file.csv',
      }),
    ).toThrow(/identical/)
  })

  it('treats an item rename as a withdrawal and new item wherever the original quantity was positive', () => {
    const before = allocation(
      store('001', { Poster: 3, Flyer: 0 }),
      store('002', { Poster: 0, Flyer: 4 }),
    )
    const after = {
      items: ['Banner', 'Flyer'],
      stores: [
        store('001', { Banner: 3, Flyer: 0 }),
        store('002', { Banner: 0, Flyer: 4 }),
      ],
    }
    expect(diffAllocations(before, after)).toMatchObject([
      {
        id: '001',
        lines: [
          { item: 'Banner', before: 0, after: 3 },
          { item: 'Poster', before: 3, after: 0 },
        ],
      },
    ])
    const campaign = start(before)
    campaign.status = { '001': 'packed', '002': 'packed' }
    expect(
      issueRelease(campaign, { allocation: after, source: 'rename.csv' })
        .status,
    ).toEqual({ '001': 'recheck', '002': 'packed' })
  })

  it('retains a new all-zero column in history without reopening already packed locations', () => {
    const last = start(approved)
    last.status['001'] = 'packed'
    const after = {
      items: [...approved.items, 'Reserve'],
      stores: approved.stores.map((s) => ({
        ...s,
        quantities: { ...s.quantities, Reserve: 0 },
      })),
    }
    const next = issueRelease(last, {
      allocation: after,
      source: 'new-column.csv',
    })
    expect(next.status['001']).toBe('packed')
    expect(next.releases[1].allocation.items).toContain('Reserve')
  })

  it('preserves pending rechecks through later issues and restarts a re-added store as open', () => {
    const original = start(approved)
    original.status['001'] = 'packed'
    original.status['002'] = 'packed'
    const second = issueRelease(original, {
      allocation: allocation(store('001', { Poster: 4, Flyer: 4 })),
      source: 'second',
    })
    const third = issueRelease(second, {
      allocation: allocation(
        store('001', { Poster: 4, Flyer: 4 }),
        approved.stores[1],
      ),
      source: 'third',
    })
    expect(second.status).toEqual({ '001': 'recheck' })
    expect(third.status).toEqual({ '001': 'recheck', '002': 'open' })
    expect(parseBackup(JSON.stringify(third))).toEqual(third)
  })
})

describe('input validation', () => {
  it('processes a 300-store × 90-item allocation and resolves one changed destination', () => {
    const items = Array.from({ length: 90 }, (_, i) => `SKU-${i}`)
    const stores = Array.from({ length: 300 }, (_, i) =>
      store(
        String(i).padStart(4, '0'),
        Object.fromEntries(items.map((k) => [k, 1])),
      ),
    )
    const matrix = validateAllocation({ items, stores })
    const revised = validateAllocation(matrix)
    revised.stores[299].quantities['SKU-89'] = 1_000_000
    expect(diffAllocations(matrix, revised)).toMatchObject([
      { id: '0299', lines: [{ item: 'SKU-89', before: 1, after: 1_000_000 }] },
    ])
    expect(
      parseBackup(JSON.stringify(start(revised))).releases[0].allocation.stores,
    ).toHaveLength(300)
  })

  it.each([NaN, 1.5, -1, 1_000_001, true, null, '0', ''])(
    'rejects invalid quantity %p',
    (qty) => {
      expect(() =>
        validateAllocation({
          items: ['A'],
          stores: [
            { id: '001', name: '', address: '', quantities: { A: qty } },
          ],
        }),
      ).toThrow()
    },
  )

  it('rejects duplicates, unknown keys, missing quantities, invalid identifiers and oversize inputs', () => {
    const item = store('001', { A: 1 })
    const matrix = { items: ['A'], stores: [item] }
    for (const value of [
      { ...matrix, items: ['A', 'A'] },
      { ...matrix, stores: [item, item] },
      { ...matrix, items: ['A', 'B'] },
      { ...matrix, items: [] },
      { ...matrix, stores: [] },
      { ...matrix, stores: [store(' ', { A: 1 })] },
      { ...matrix, stores: [store('001', { A: 1, Extra: 0 })] },
      { ...matrix, stores: [{ id: '001', name: '', quantities: { A: 0 } }] },
      { ...matrix, stores: [store('constructor', { A: 1 })] },
      { ...matrix, items: ['__proto__'] },
      { ...matrix, stores: [{ ...item, quantities: Object.create({ A: 1 }) }] },
      { ...matrix, stores: Array(1_001).fill(item) },
      { ...matrix, items: Array(201).fill('A') },
      { items: Array(200).fill('A'), stores: Array(501).fill(item) },
    ])
      expect(() => validateAllocation(value)).toThrow()
    expect(validateAllocation(matrix).stores[0].id).toBe('001')
  })
})

describe('campaign backups', () => {
  it('restores every release and current packing statuses and accepts ISO timezone offsets', () => {
    const baseline = start(approved)
    const campaign = issueRelease(
      baseline,
      { allocation: allocation(approved.stores[0]), source: 'revised.csv' },
      '2028-02-29T08:30:00-08:00',
    )
    campaign.status['001'] = 'packed'
    expect(parseBackup(JSON.stringify(campaign))).toEqual(campaign)
  })

  it('validates historical versions, status keys, release numbers and real dates', () => {
    const valid = issueRelease(start(approved), {
      allocation: allocation(approved.stores[0]),
      source: 'v2',
    })
    const malformed: unknown[] = [
      { ...valid, schema: 2 },
      { ...valid, demo: 1 },
      { ...valid, title: '  ' },
      { ...valid, releases: [] },
      { ...valid, status: { '001': 'packed', stale: 'open' } },
      { ...valid, status: {} },
      { ...valid, status: { '001': 'closed' } },
      { ...valid, extra: 1 },
      {
        ...valid,
        releases: [
          { ...valid.releases[0], allocation: { items: ['A'], stores: [] } },
          valid.releases[1],
        ],
      },
      {
        ...valid,
        releases: [valid.releases[0], { ...valid.releases[1], number: 3 }],
      },
      ...[
        '2026-02-30T00:00:00Z',
        'today',
        '2026-12-01',
        '2026-12-01T24:00:00Z',
      ].map((issuedAt) => ({
        ...valid,
        releases: [{ ...valid.releases[0], issuedAt }, valid.releases[1]],
      })),
      ...['__proto__', 'prototype', 'constructor', 'toString'].map((id) => ({
        ...valid,
        releases: [
          {
            ...valid.releases[0],
            allocation: allocation(store(id, { Poster: 1, Flyer: 1 })),
          },
        ],
        status: { [id]: 'open' },
      })),
    ]
    for (const value of malformed)
      expect(() => parseBackup(JSON.stringify(value))).toThrow()
    expect(() => parseBackup('{"schema":1,')).toThrow(/JSON/)
    expect(() => parseBackup(' '.repeat(12_000_001))).toThrow(/size limit/)
  })

  it('rejects oversized history before accepting another release', () => {
    const last = start(allocation(store('001', { Poster: 1, Flyer: 1 })))
    const original = last.releases[0]
    last.releases = Array.from({ length: 60 }, (_, i) => ({
      ...original,
      number: i + 1,
      allocation: allocation(store('001', { Poster: i, Flyer: 1 })),
    }))
    expect(parseBackup(JSON.stringify(last)).releases).toHaveLength(60)
    expect(() =>
      issueRelease(last, {
        source: 'one more',
        allocation: original.allocation,
      }),
    ).toThrow(/history limit/)
    expect(() =>
      parseBackup(
        JSON.stringify({ ...last, releases: [...last.releases, original] }),
      ),
    ).toThrow(/60/)
  })
})

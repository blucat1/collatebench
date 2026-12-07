import type {
  Allocation,
  Campaign,
  Destination,
  ItemChange,
  PackStatus,
  Pending,
  Release,
  StoreChange,
} from './types'

const maxHistory = 60
const maxHistoryCells = 500_000
const maxBackupCharacters = 12_000_000
const unsafeKeys = new Set([
  ...Object.getOwnPropertyNames(Object.prototype),
  'prototype',
])

function invalid(message: string): never {
  throw new Error(message)
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    invalid(`${label} must be an object.`)
  }
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== null && prototype !== Object.prototype)
    invalid(`${label} has an invalid prototype.`)
  return value as Record<string, unknown>
}

function exactKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
  label: string,
) {
  if (
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key))
  ) {
    invalid(`${label} has missing or unexpected fields.`)
  }
}

function field(
  value: unknown,
  label: string,
  max: number,
  required = true,
): string {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    (required && !value.trim())
  ) {
    invalid(
      `${label} must be ${required ? 'nonempty ' : ''}text of at most ${max} characters.`,
    )
  }
  return value
}

function key(value: unknown, label: string): string {
  const id = field(value, label, 200)
  if (id.trim() !== id || unsafeKeys.has(id) || /\p{Cc}/u.test(id)) {
    invalid(
      `${label} contains a reserved name, control character or surrounding whitespace.`,
    )
  }
  return id
}

function cells(allocation: Allocation) {
  return allocation.items.length * allocation.stores.length
}

export function validateAllocation(value: unknown): Allocation {
  const allocation = record(value, 'Allocation')
  exactKeys(allocation, ['items', 'stores'], 'Allocation')
  const { items: rawItems, stores: rawStores } = allocation
  if (!Array.isArray(rawItems) || !rawItems.length || rawItems.length > 200) {
    invalid('An allocation must contain 1 to 200 items.')
  }
  if (
    !Array.isArray(rawStores) ||
    !rawStores.length ||
    rawStores.length > 1_000
  ) {
    invalid('An allocation must contain 1 to 1,000 stores.')
  }
  if (rawItems.length * rawStores.length > 100_000)
    invalid('An allocation can contain at most 100,000 quantity cells.')

  const items = Array.from(rawItems, (item) => key(item, 'Item'))
  if (new Set(items).size !== items.length)
    invalid('Item names must be unique.')
  const ids = new Set<string>()
  const stores = Array.from(rawStores, (raw) => {
    const store = record(raw, 'Store')
    exactKeys(store, ['id', 'name', 'address', 'quantities'], 'Store')
    const id = key(store.id, 'Store ID')
    if (ids.has(id)) invalid(`Duplicate store ID “${id}”.`)
    ids.add(id)
    const name = field(store.name, 'Store name', 400, false)
    const address = field(store.address, 'Store address', 1_000, false)
    const rawQuantities = record(store.quantities, 'Store quantities')
    exactKeys(rawQuantities, items, `Quantities for store ${id}`)
    const quantities: Record<string, number> = {}
    for (const item of items) {
      const qty = rawQuantities[item]
      if (
        typeof qty !== 'number' ||
        !Number.isInteger(qty) ||
        qty < 0 ||
        qty > 1_000_000
      ) {
        invalid(
          `Store ${id}, item ${item} requires a whole quantity from 0 to 1,000,000.`,
        )
      }
      quantities[item] = qty
    }
    return { id, name, address, quantities }
  })
  return { items, stores }
}

function changedItems(
  items: string[],
  before?: Destination,
  after?: Destination,
): ItemChange[] {
  const changes: ItemChange[] = []
  for (const item of items) {
    const oldQuantity = before?.quantities[item] ?? 0
    const newQuantity = after?.quantities[item] ?? 0
    if (oldQuantity !== newQuantity)
      changes.push({ item, before: oldQuantity, after: newQuantity })
  }
  return changes
}

export function diffAllocations(
  before: Allocation,
  after: Allocation,
): StoreChange[] {
  const remaining = new Map(before.stores.map((store) => [store.id, store]))
  const items = [...new Set([...after.items, ...before.items])]
  const changes: StoreChange[] = []
  for (const store of after.stores) {
    const previous = remaining.get(store.id)
    const lines = changedItems(items, previous, store)
    if (!previous) {
      changes.push({
        id: store.id,
        kind: 'added',
        after: store,
        detailsChanged: false,
        lines,
      })
    } else {
      remaining.delete(store.id)
      const detailsChanged =
        previous.name !== store.name || previous.address !== store.address
      if (detailsChanged || lines.length) {
        changes.push({
          id: store.id,
          kind: 'modified',
          before: previous,
          after: store,
          detailsChanged,
          lines,
        })
      }
    }
  }
  for (const store of remaining.values()) {
    changes.push({
      id: store.id,
      kind: 'removed',
      before: store,
      detailsChanged: false,
      lines: changedItems(items, store),
    })
  }
  return changes
}

function timestamp(value: unknown): string {
  const iso = field(value, 'Release date', 40)
  const format =
    /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u
  if (!format.test(iso) || !Number.isFinite(Date.parse(iso)))
    invalid('Release date must be an ISO timestamp with a time zone.')
  // Date.parse can normalize a non-existent February 30 to the following month.
  const date = iso.slice(0, 10)
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date)
    invalid('Release date is not a valid calendar day.')
  return iso
}

function readCampaign(value: unknown, allowEmpty: boolean): Campaign {
  const campaign = record(value, 'Campaign')
  exactKeys(
    campaign,
    ['schema', 'title', 'demo', 'releases', 'status'],
    'Campaign',
  )
  if (campaign.schema !== 1) invalid('Unsupported campaign backup version.')
  const title = field(campaign.title, 'Campaign title', 200)
  if (typeof campaign.demo !== 'boolean')
    invalid('Campaign demo marker must be true or false.')
  if (
    !Array.isArray(campaign.releases) ||
    campaign.releases.length > maxHistory ||
    (!allowEmpty && !campaign.releases.length)
  ) {
    invalid(
      `Campaign must contain ${allowEmpty ? '0' : '1'} to ${maxHistory} releases.`,
    )
  }
  let totalCells = 0
  const releases = Array.from(campaign.releases, (input, index): Release => {
    const raw = record(input, 'Release')
    exactKeys(raw, ['number', 'issuedAt', 'source', 'allocation'], 'Release')
    if (raw.number !== index + 1)
      invalid('Release numbers must begin at 1 and increase by 1.')
    const issuedAt = timestamp(raw.issuedAt)
    const source = field(raw.source, 'Release source', 512)
    const allocation = validateAllocation(raw.allocation)
    totalCells += cells(allocation)
    if (totalCells > maxHistoryCells)
      invalid('Campaign exceeds its release history size limit.')
    return { number: index + 1, issuedAt, source, allocation }
  })
  const rawStatus = record(campaign.status, 'Packing status')
  const ids = releases.at(-1)?.allocation.stores.map((store) => store.id) ?? []
  exactKeys(rawStatus, ids, 'Current store statuses')
  const status: Record<string, PackStatus> = {}
  for (const id of ids) {
    const state = rawStatus[id]
    if (state !== 'open' && state !== 'packed' && state !== 'recheck')
      invalid(`Invalid packing status for store ${id}.`)
    status[id] = state
  }
  return { schema: 1, title, demo: campaign.demo, releases, status }
}

export function parseBackup(text: string): Campaign {
  if (typeof text !== 'string' || text.length > maxBackupCharacters)
    invalid('Backup exceeds its size limit.')
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    invalid('Backup is not valid JSON.')
  }
  return readCampaign(value, false)
}

export function issueRelease(
  campaign: Campaign,
  pending: Pending,
  at = new Date().toISOString(),
): Campaign {
  const current = readCampaign(campaign, true)
  const allocation = validateAllocation(pending.allocation)
  const source = field(pending.source, 'Release source', 512)
  const issuedAt = timestamp(at)
  if (
    current.releases.length >= maxHistory ||
    current.releases.reduce(
      (sum, release) => sum + cells(release.allocation),
      0,
    ) +
      cells(allocation) >
      maxHistoryCells
  ) {
    invalid(
      'Campaign reached its release history limit. Export it and start a new campaign.',
    )
  }
  const previous = current.releases.at(-1)?.allocation
  const changes = previous ? diffAllocations(previous, allocation) : []
  if (previous && !changes.length) {
    const oldItems = new Set(previous.items)
    if (
      oldItems.size === allocation.items.length &&
      allocation.items.every((item) => oldItems.has(item))
    ) {
      invalid('This allocation is identical to the current release.')
    }
  }
  const changed = new Set(changes.map((change) => change.id))
  const status: Record<string, PackStatus> = {}
  for (const { id } of allocation.stores) {
    const original = current.status[id] ?? 'open'
    status[id] = changed.has(id) && original === 'packed' ? 'recheck' : original
  }
  const release: Release = {
    number: current.releases.length + 1,
    issuedAt,
    source,
    allocation,
  }
  const result: Campaign = {
    ...current,
    releases: [...current.releases, release],
    status,
  }
  if (JSON.stringify(result).length > maxBackupCharacters)
    invalid('Campaign exceeds its backup size limit.')
  return result
}

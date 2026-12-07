export interface Destination {
  id: string
  name: string
  address: string
  quantities: Record<string, number>
}

export interface Allocation {
  items: string[]
  stores: Destination[]
}

export type PackStatus = 'open' | 'packed' | 'recheck'

export interface Release {
  number: number
  issuedAt: string
  source: string
  allocation: Allocation
}

export interface Campaign {
  schema: 1
  title: string
  demo: boolean
  releases: Release[]
  status: Record<string, PackStatus>
}

export interface ItemChange {
  item: string
  before: number
  after: number
}

export interface StoreChange {
  id: string
  kind: 'added' | 'removed' | 'modified'
  detailsChanged: boolean
  before?: Destination
  after?: Destination
  lines: ItemChange[]
}

export interface Pending {
  source: string
  allocation: Allocation
}

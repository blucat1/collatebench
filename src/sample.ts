import type { Allocation, Campaign, Destination, Release } from './types'

const items = ['Window poster', 'Shelf strip', 'Counter card', 'Hang tag']
const destinations: [string, string, string, number[]][] = [
  ['001', 'North Loop', '210 Sample Ave, Minneapolis, MN', [2, 8, 4, 12]],
  ['007', 'Ballard', '17 Example St, Seattle, WA', [3, 12, 4, 16]],
  ['012', 'Eastside', '93 Demo Way, Austin, TX', [2, 10, 4, 10]],
  ['018', 'Silver Lake', '18 Sample Place, Los Angeles, CA', [2, 8, 3, 8]],
  ['021', 'Pearl District', '21 Example Rd, Portland, OR', [3, 12, 6, 16]],
  ['033', 'Capitol Hill', '33 Sample St, Denver, CO', [2, 6, 3, 8]],
  ['041', 'Wicker Park', '41 Example Ave, Chicago, IL', [2, 8, 4, 10]],
  ['052', 'West End', '52 Demo St, Nashville, TN', [2, 6, 2, 8]],
]

function row([
  id,
  name,
  address,
  counts,
]: (typeof destinations)[number]): Destination {
  return {
    id,
    name,
    address,
    quantities: Object.fromEntries(items.map((item, i) => [item, counts[i]])),
  }
}

function atRevision(version: number): Allocation {
  const stores = destinations.map(row)
  if (version === 1) {
    stores[0].quantities['Shelf strip'] = 4
    stores[2].quantities['Counter card'] = 6
    stores.pop()
  }
  if (version === 3) {
    stores[1].quantities['Hang tag'] = 12
    stores[4].quantities['Window poster'] = 4
    stores[7].address = '80 Demo St, Nashville, TN'
    stores.splice(3, 1)
  }
  return { items: [...items], stores }
}

export const sampleNext = () => ({
  source: 'alpine-spring-r03.csv',
  allocation: atRevision(3),
})

export function demoCampaign(): Campaign {
  const releases: Release[] = [1, 2].map((number) => ({
    number,
    issuedAt:
      number === 1 ? '2026-03-05T15:00:00.000Z' : '2026-03-06T17:30:00.000Z',
    source: 'alpine-spring-r0' + number + '.csv',
    allocation: atRevision(number),
  }))
  return {
    schema: 1,
    title: 'Spring retail kits',
    demo: true,
    releases,
    status: {
      '001': 'recheck',
      '007': 'packed',
      '012': 'open',
      '018': 'open',
      '021': 'packed',
      '033': 'packed',
      '041': 'open',
      '052': 'open',
    },
  }
}

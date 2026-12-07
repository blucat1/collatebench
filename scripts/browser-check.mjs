import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { strFromU8, unzipSync } from 'fflate'
import Papa from 'papaparse'
import { chromium } from 'playwright-core'

const url = new URL(process.env.CHECK_URL || 'http://localhost:4173/')
const artifacts = fileURLToPath(new URL('../.test-output/', import.meta.url))
const candidates = [
  chromium.executablePath(),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  process.env.PROGRAMFILES &&
    path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
]
const executablePath =
  process.env.CHROME_PATH ||
  candidates.find((candidate) => candidate && existsSync(candidate))
if (!executablePath)
  throw new Error('Set CHROME_PATH to a Chrome or Chromium executable.')
await mkdir(artifacts, { recursive: true })
const browser = await chromium.launch({ executablePath, headless: true })
const errors = []
const accessibility = []

function button(container, name) {
  return container.getByRole('button', { name, exact: true })
}

function kit(page, store) {
  const [name, id] = store.split(' #')
  return page
    .getByRole('button')
    .filter({ has: page.getByText('#' + id, { exact: true }) })
    .filter({ hasText: name })
}

async function context(options = {}) {
  const instance = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    ...options,
  })
  instance.setDefaultTimeout(10_000)
  instance.on('page', (page) => {
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    page.on('response', (response) => {
      if (
        response.url().startsWith(url.origin + '/') &&
        response.status() >= 400
      ) {
        errors.push(`HTTP ${response.status()} ${response.url()}`)
      }
    })
  })
  return instance
}

async function open(ctx) {
  const page = await ctx.newPage()
  await page.goto(url.href, { waitUntil: 'networkidle' })
  await button(page, 'Manage local workspace').waitFor()
  return page
}

async function heading(page, name) {
  await page.getByRole('heading', { name, exact: true, level: 1 }).waitFor()
}

async function audit(page, label) {
  await page.evaluate(() => document.fonts.ready)
  const results = await new AxeBuilder({ page }).analyze()
  const severe = results.violations.filter(
    (v) => v.impact === 'serious' || v.impact === 'critical',
  )
  for (const finding of severe) {
    const nodes = finding.nodes
      .slice(0, 3)
      .map((node) => node.target.join(' ') + ' ' + (node.failureSummary || ''))
      .join('\n')
    accessibility.push(`${label} · ${finding.id} · ${nodes}`)
  }
  console.log(`${label}: ${severe.length} serious/critical accessibility rules`)
}

async function metric(page, name, expected) {
  const label = page.getByText(name, { exact: true })
  const card = page.locator('.metric').filter({ has: label })
  assert.equal(await card.locator('b').innerText(), String(expected), name)
}

async function finishKit(page, store, action) {
  await kit(page, store).click()
  const dialog = page.getByRole('dialog')
  await button(dialog, action).click()
  await dialog.waitFor({ state: 'hidden' })
}

async function closeDialog(page) {
  const modal = page.getByRole('dialog')
  await button(modal, 'Close dialog').click()
  await modal.waitFor({ state: 'hidden' })
}

async function issue(page, revision) {
  const modal = page.getByRole('dialog')
  const agreement = modal.getByRole('checkbox')
  if (await agreement.count()) {
    assert.equal(await button(modal, 'Issue ' + revision).isDisabled(), true)
    await agreement.check()
  }
  await button(modal, 'Issue ' + revision).click()
  await modal.waitFor({ state: 'hidden' })
  await page
    .getByRole('status')
    .filter({ hasText: revision + ' issued' })
    .waitFor()
}

async function download(page, name) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    button(page.getByRole('dialog'), name).click(),
  ])
  assert.equal(await file.failure(), null, name)
  const stream = await file.createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return { name: file.suggestedFilename(), bytes: Buffer.concat(chunks) }
}

function csvRows(archive, name) {
  const parsed = Papa.parse(strFromU8(archive[name]), {
    header: true,
    skipEmptyLines: true,
  })
  assert.deepEqual(parsed.errors, [], name)
  return parsed.data
}

async function upload(page, campaign, csv) {
  if (campaign) {
    await button(page, 'Manage local workspace').click()
    await button(page.getByRole('dialog'), 'New campaign').click()
  } else {
    await button(page, 'Import revision').click()
  }
  const modal = page.getByRole('dialog')
  await modal.getByLabel('Upload spreadsheet').setInputFiles({
    name: campaign ? 'original.csv' : 'correction.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  await modal.getByRole('heading', { name: 'Match your columns' }).waitFor()
  if (campaign) await modal.getByLabel('Campaign name').fill(campaign)
  await button(modal, 'Review allocation').click()
}

async function demoFlow() {
  const ctx = await context()
  try {
    const page = await open(ctx)
    await heading(page, 'Spring retail kits')
    await metric(page, 'Destinations', 8)
    await metric(page, 'Allocated pieces', 206)
    await metric(page, 'Packed kits', 3)
    await metric(page, 'Needs recheck', 1)
    await audit(page, 'Desktop packing bench')
    await page.screenshot({
      path: path.join(artifacts, 'desktop-bench.png'),
      fullPage: true,
    })

    await kit(page, 'North Loop #001').click()
    await page
      .getByRole('dialog')
      .getByText('Approved kit', { exact: true })
      .waitFor()
    await audit(page, 'Packed-kit correction')
    await button(page.getByRole('dialog'), 'Confirm corrected kit').click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.reload({ waitUntil: 'networkidle' })
    await metric(page, 'Packed kits', 4)
    await metric(page, 'Needs recheck', 0)

    await button(page, 'Preview sample revision').click()
    const review = page.getByRole('dialog', { name: 'Review revision' })
    await review.getByText('4 affected destinations', { exact: true }).waitFor()
    await review.getByText('Silver Lake', { exact: true }).click()
    await review.getByText(/Withdraw this destination/).waitFor()
    await audit(page, 'Revision approval')
    await page.screenshot({
      path: path.join(artifacts, 'desktop-revision.png'),
      fullPage: true,
    })
    await issue(page, 'R03')
    await metric(page, 'Destinations', 7)
    await metric(page, 'Allocated pieces', 182)
    await metric(page, 'Packed kits', 2)
    await metric(page, 'Needs recheck', 2)
    assert.equal(await kit(page, 'Silver Lake #018').count(), 0)
    assert.match(await kit(page, 'Ballard #007').innerText(), /Recheck/)
    assert.match(await kit(page, 'North Loop #001').innerText(), /Packed/)

    await button(page, 'View release history').click()
    const history = page.getByRole('dialog')
    await history.getByLabel('Approved release').selectOption('0')
    await history.getByText(/7 destinations · 186 pieces/).waitFor()
    await closeDialog(page)
    await button(page, 'Field guide').click()
    await heading(page, 'Field guide')
    await page.getByText('$87.50', { exact: true }).waitFor()
    const samples = await page
      .getByRole('link', { name: /example.*CSV/i })
      .all()
    assert.equal(samples.length, 2, 'Guide must offer both sample spreadsheets')
    for (const link of samples) {
      const target = new URL(await link.getAttribute('href'), page.url())
      const result = await ctx.request.get(target.href)
      assert.ok(result.ok(), 'Example CSV should be downloadable')
      assert.match(await result.text(), /store[ _]id/i)
    }
    await audit(page, 'Field guide')
    console.log(
      'Passed: demo counts, kit recheck, IndexedDB reload, revision issue, historical release and guide',
    )
  } finally {
    await ctx.close()
  }
}

async function customerFlow() {
  const ctx = await context()
  try {
    const page = await open(ctx)
    const title = 'December window campaign'
    const header = 'Store ID,Store name,Address,Poster,Card\n'
    const original =
      header + '0001,Harbor,12 A Street,3,2\n0002,Valley,13 A Street,1,0\n'
    const correction =
      header + '0001,Harbor,12 A Street,0,4\n0003,Cove,17 A Street,2,1\n'
    await upload(page, title, original)
    await issue(page, 'R01')
    await heading(page, title)
    await metric(page, 'Allocated pieces', 6)
    await finishKit(page, 'Harbor #0001', 'Mark packed')
    await upload(page, undefined, correction)
    const review = page.getByRole('dialog')
    await review.getByText('3 affected destinations', { exact: true }).waitFor()
    await issue(page, 'R02')
    await metric(page, 'Allocated pieces', 7)
    await metric(page, 'Needs recheck', 1)
    await button(page, 'Export packet').click()
    const modal = page.getByRole('dialog', { name: 'Export release' })
    await modal.getByLabel('Issued release').waitFor()
    await audit(page, 'Export packet')
    const zip = await download(page, 'Download ZIP')
    assert.match(zip.name, /r2-packet\.zip$/)
    const archive = unzipSync(zip.bytes)
    assert.deepEqual(Object.keys(archive).sort(), [
      'allocation.csv',
      'changes.csv',
      'correction-slips.html',
      'packing-slips.html',
      'reconciliation.csv',
      'reconciliation.html',
      'release.txt',
    ])
    const total = csvRows(archive, 'reconciliation.csv').find(
      (row) => row.row === 'TOTAL',
    )
    assert.deepEqual(
      [
        total.previous_pieces,
        total.added_pieces,
        total.removed_pieces,
        total.revised_pieces,
      ],
      ['6', '5', '4', '7'],
    )
    assert.deepEqual(
      csvRows(archive, 'allocation.csv').map((row) => row.store_id),
      ['0001', '0003'],
    )
    assert.match(strFromU8(archive['correction-slips.html']), /WITHDRAW KIT/)
    assert.match(strFromU8(archive['correction-slips.html']), /0002/)
    const changes = csvRows(archive, 'changes.csv')
    assert.ok(
      changes.some(
        (row) =>
          row.store_id === '0001' &&
          row.item === 'Poster' &&
          row.signed_delta === '-3',
      ),
    )

    await modal.getByLabel('Issued release').selectOption('1')
    const historical = unzipSync((await download(page, 'Download ZIP')).bytes)
    assert.equal('correction-slips.html' in historical, false)
    assert.deepEqual(
      csvRows(historical, 'allocation.csv').map((row) => row.store_id),
      ['0001', '0002'],
    )
    const backup = await download(page, 'Save JSON')
    const saved = JSON.parse(backup.bytes.toString())
    assert.equal(saved.title, title)
    assert.equal(saved.demo, false)
    assert.deepEqual(
      saved.releases.map((release) => release.number),
      [1, 2],
    )
    assert.deepEqual(saved.status, { '0001': 'recheck', '0003': 'open' })
    await closeDialog(page)

    await button(page, 'Manage local workspace').click()
    await button(page.getByRole('dialog'), 'Load fictional demo').click()
    await button(page.getByRole('dialog'), 'Load demo').click()
    await heading(page, 'Spring retail kits')
    await button(page, 'Manage local workspace').click()
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      button(page.getByRole('dialog'), 'Restore a backup').click(),
    ])
    await chooser.setFiles({
      name: backup.name,
      mimeType: 'application/json',
      buffer: backup.bytes,
    })
    await button(page.getByRole('dialog'), 'Restore campaign').click()
    await heading(page, title)
    await page.reload({ waitUntil: 'networkidle' })
    await heading(page, title)
    await metric(page, 'Needs recheck', 1)
    await button(page, 'Export packet').click()
    const roundTrip = JSON.parse(
      (await download(page, 'Save JSON')).bytes.toString(),
    )
    assert.deepEqual(roundTrip, saved)
    console.log(
      'Passed: CSV import, new campaign, physical status, correction, both ZIP releases, JSON restore round trip',
    )
  } finally {
    await ctx.close()
  }
}

async function concurrentFlow() {
  const ctx = await context()
  try {
    const first = await open(ctx)
    const second = await open(ctx)
    await finishKit(first, 'Eastside #012', 'Mark packed')
    await kit(second, 'Silver Lake #018').click()
    await button(second.getByRole('dialog'), 'Mark packed').click()
    await second
      .getByText(/Another tab saved a newer version/)
      .first()
      .waitFor({ state: 'attached' })
    await second.reload({ waitUntil: 'networkidle' })
    assert.match(await kit(second, 'Eastside #012').innerText(), /Packed/)
    assert.match(await kit(second, 'Silver Lake #018').innerText(), /To pack/)
    await finishKit(second, 'Silver Lake #018', 'Mark packed')
    await first.reload({ waitUntil: 'networkidle' })
    await metric(first, 'Packed kits', 5)
    console.log(
      'Passed: stale second tab refused, recovery after reload preserved both intentional changes',
    )
  } finally {
    await ctx.close()
  }
}

async function mobileFlow() {
  const ctx = await context({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  })
  try {
    const page = await open(ctx)
    await heading(page, 'Spring retail kits')
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      '390px page overflows',
    )
    await audit(page, '390px packing bench')
    await page.screenshot({
      path: path.join(artifacts, 'mobile-bench.png'),
      fullPage: true,
    })
    await page.getByLabel('Filter packing status').selectOption('recheck')
    assert.equal(await page.locator('.queue-list button').count(), 1)
    await page
      .getByRole('searchbox', { name: 'Search stores' })
      .fill('no results')
    await button(page, 'Clear filters').click()
    await button(page, 'Import revision').click()
    const modal = page.getByRole('dialog')
    await button(modal, 'Paste spreadsheet rows').click()
    await modal
      .getByRole('textbox', { name: /Spreadsheet rows/ })
      .fill('Store ID,Poster\n0001,\n')
    await button(modal, 'Read pasted rows').click()
    await button(modal, 'Review allocation').click()
    await modal.getByRole('alert').filter({ hasText: /blank/ }).waitFor()
    assert.equal(
      await modal.evaluate(
        (node) => node.getBoundingClientRect().width <= innerWidth,
      ),
      true,
      '390px dialog overflows',
    )
    await audit(page, '390px spreadsheet mapping')
    console.log(
      'Passed: touch viewport, status/search filtering and explicit blank quantity rejection',
    )
  } finally {
    await ctx.close()
  }
}

try {
  await demoFlow()
  await customerFlow()
  await concurrentFlow()
  await mobileFlow()
  assert.deepEqual(errors, [], 'Browser console, runtime, or HTTP errors')
  assert.deepEqual(
    accessibility,
    [],
    'Serious or critical accessibility findings',
  )
  console.log('PASS · ' + url.href)
} finally {
  await browser.close()
}

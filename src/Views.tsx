import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Layers3,
  Minus,
  PackageCheck,
  Plus,
  RotateCcw,
} from 'lucide-react'
import type {
  Allocation,
  Campaign,
  Destination,
  PackStatus,
  Pending,
  Release,
  StoreChange,
} from './types'
import { diffAllocations } from './domain'
import Dialog from './Dialog'

export const count = (value: number) => value.toLocaleString('en-US')
export const fmtDate = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value))
export const rev = (number: number) => 'R' + String(number).padStart(2, '0')
export const pieces = (store: Destination) =>
  Object.values(store.quantities).reduce((a, b) => a + b, 0)
export const sum = (allocation: Allocation) =>
  allocation.stores.reduce((n, store) => n + pieces(store), 0)
export const states = { open: 'To pack', packed: 'Packed', recheck: 'Recheck' }
export function StateTag({ status }: { status: PackStatus }) {
  return (
    <span className={'state-tag ' + status}>
      <i />
      {states[status]}
    </span>
  )
}
export function changeTotals(changes: StoreChange[]) {
  let add = 0,
    remove = 0
  for (const store of changes)
    for (const line of store.lines) {
      const delta = line.after - line.before
      if (delta > 0) add += delta
      if (delta < 0) remove -= delta
    }
  return { add, remove }
}
export function ChangeLines({ change }: { change: StoreChange }) {
  return (
    <div className="change-lines">
      {change.kind === 'added' && (
        <p className="change-note">Create a new kit for this destination.</p>
      )}
      {change.kind === 'removed' && (
        <p className="change-note">
          Withdraw this destination. Hold the kit and return its contents if
          already assembled.
        </p>
      )}
      {change.detailsChanged && change.kind === 'modified' && (
        <p className="change-note">
          Verify the destination label. Previously{' '}
          {change.before?.name || change.id} ·{' '}
          {change.before?.address || 'No address'}. Now{' '}
          {change.after?.name || change.id} ·{' '}
          {change.after?.address || 'No address'}.
        </p>
      )}
      {change.lines.map((line) => (
        <div className="delta-line" key={line.item}>
          <span>{line.item}</span>
          <span>
            {count(line.before)} → {count(line.after)}
          </span>
          <strong className={line.after > line.before ? 'plus' : 'minus'}>
            {line.after > line.before ? 'Add ' : 'Remove '}
            {count(Math.abs(line.after - line.before))}
          </strong>
        </div>
      ))}
    </div>
  )
}
export function Review({
  campaign,
  pending,
  newTitle,
  onClose,
  onIssue,
  busy,
}: {
  campaign: Campaign
  pending: Pending
  newTitle?: string
  onClose: () => void
  onIssue: () => void
  busy: boolean
}) {
  const [ack, setAck] = useState(false)
  const [expanded, setExpanded] = useState(12)
  const prev = campaign.releases.at(-1)!
  const old: Allocation = newTitle ? { items: [], stores: [] } : prev.allocation
  const changes = diffAllocations(old, pending.allocation)
  const sameHeaders =
    old.items.length === pending.allocation.items.length &&
    old.items.every((item) => pending.allocation.items.includes(item))
  const identical = !changes.length && sameHeaders
  const nextNumber = newTitle ? 1 : prev.number + 1
  const previous = campaign.releases.at(-2)
  const priorWithdrawals =
    !newTitle &&
    previous &&
    diffAllocations(previous.allocation, prev.allocation).some(
      (x) => x.kind === 'removed',
    )
  const outstanding =
    !newTitle && Object.values(campaign.status).some((s) => s === 'recheck')
  const needsAck = !!(outstanding || priorWithdrawals || newTitle)
  return (
    <Dialog
      wide
      title={newTitle ? 'Review new campaign' : 'Review revision'}
      onClose={onClose}
    >
      <p className="modal-hint">
        {pending.source} · {count(pending.allocation.stores.length)}{' '}
        destinations · {count(sum(pending.allocation))} pieces
      </p>
      {newTitle && (
        <p>
          Issuing <b>{newTitle}</b> replaces the campaign on this device.
          Download the current campaign backup first if you want to keep it.
        </p>
      )}
      <div className="review-summary">
        <Layers3 size={22} />
        <div>
          <strong>
            {identical
              ? 'Allocation is unchanged'
              : count(changes.length) + ' affected destinations'}
          </strong>
          <small>
            {newTitle
              ? 'First approved allocation'
              : rev(prev.number) + ' to ' + rev(nextNumber)}{' '}
            · {pending.allocation.items.length} components
          </small>
        </div>
      </div>
      {!sameHeaders && old.items.length > 0 && (
        <p className="change-note">
          Component list changed. Added:{' '}
          {pending.allocation.items
            .filter((s) => !old.items.includes(s))
            .join(', ') || 'none'}
          . Removed:{' '}
          {old.items
            .filter((s) => !pending.allocation.items.includes(s))
            .join(', ') || 'none'}
          .
        </p>
      )}
      {changes.slice(0, expanded).map((change) => (
        <details className="change-row" key={change.id}>
          <summary>
            <b>{change.after?.name || change.before?.name || change.id}</b>{' '}
            <span>
              #{change.id} · {change.kind}
            </span>
          </summary>
          <ChangeLines change={change} />
        </details>
      ))}
      {expanded < changes.length && (
        <button
          className="btn secondary"
          onClick={() => setExpanded((n) => n + 30)}
        >
          Show more destinations
        </button>
      )}
      {needsAck && !identical && (
        <label className="ack">
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
          />
          <span>
            {newTitle
              ? 'I’m ready to replace the current workspace.'
              : 'I have checked outstanding corrections and withdrawals from the previous release against the bench. New correction slips start from the current approved allocation.'}
          </span>
        </label>
      )}
      <footer className="dialog-actions">
        <button className="btn secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn primary"
          onClick={onIssue}
          disabled={busy || identical || (needsAck && !ack)}
        >
          Issue {rev(nextNumber)}
        </button>
      </footer>
    </Dialog>
  )
}
export function StoreDetail({
  store,
  status,
  release,
  change,
  onClose,
  onStatus,
  busy,
}: {
  store: Destination
  status: PackStatus
  release: Release
  change?: StoreChange
  onClose: () => void
  onStatus: (next: PackStatus) => void
  busy: boolean
}) {
  const positive = release.allocation.items.filter(
    (item) => store.quantities[item] > 0,
  )
  return (
    <Dialog title={store.name || 'Store ' + store.id} onClose={onClose}>
      <div className="detail-meta">
        <span>
          Store #{store.id} · {rev(release.number)}
        </span>
        <StateTag status={status} />
      </div>
      {store.address && <p>{store.address}</p>}
      {change && (
        <section className="detail-section">
          <h3>Changes this release</h3>
          <ChangeLines change={change} />
        </section>
      )}
      <section className="detail-section">
        <h3>Approved kit</h3>
        {positive.map((item) => (
          <div className="line-item" key={item}>
            <span>{item}</span>
            <b>{count(store.quantities[item])}</b>
          </div>
        ))}
        <div className="line-total">
          <b>Total pieces</b>
          <b>{count(pieces(store))}</b>
        </div>
      </section>
      <footer className="dialog-actions">
        {status === 'packed' ? (
          <button
            className="btn secondary"
            disabled={busy}
            onClick={() => onStatus('open')}
          >
            <RotateCcw size={16} />
            Reopen kit
          </button>
        ) : (
          <button
            className="btn primary"
            disabled={busy}
            onClick={() => onStatus('packed')}
          >
            <PackageCheck size={18} />
            {status === 'recheck' ? 'Confirm corrected kit' : 'Mark packed'}
          </button>
        )}
      </footer>
    </Dialog>
  )
}
export function History({
  campaign,
  onClose,
}: {
  campaign: Campaign
  onClose: () => void
}) {
  const [selected, setSelected] = useState(campaign.releases.length - 1)
  const [page, setPage] = useState(0)
  const r = campaign.releases[selected]
  const old = campaign.releases[selected - 1]
  const changes = diffAllocations(
    old?.allocation ?? { items: [], stores: [] },
    r.allocation,
  )
  return (
    <Dialog title="Release history" wide onClose={onClose}>
      <label className="field">
        Approved release
        <select
          value={selected}
          onChange={(e) => {
            setSelected(Number(e.target.value))
            setPage(0)
          }}
        >
          {campaign.releases
            .map((a, i) => (
              <option key={a.number} value={i}>
                {rev(a.number)} · {fmtDate(a.issuedAt)} · {a.source}
              </option>
            ))
            .reverse()}
        </select>
      </label>
      <p>
        {count(r.allocation.stores.length)} destinations ·{' '}
        {count(sum(r.allocation))} pieces · {count(changes.length)} affected
        destinations
      </p>
      {changes.slice(page * 20, (page + 1) * 20).map((c) => (
        <details className="change-row" key={c.id}>
          <summary>
            <b>{c.after?.name || c.before?.name || c.id}</b>
            <span>
              #{c.id} · {c.kind}
            </span>
          </summary>
          <ChangeLines change={c} />
        </details>
      ))}
      {changes.length > 20 && (
        <div className="paginator">
          <button
            disabled={page === 0}
            onClick={() => setPage((n) => n - 1)}
            aria-label="Previous changes"
          >
            <ArrowLeft />
          </button>
          <span>
            Page {page + 1} of {Math.ceil(changes.length / 20)}
          </span>
          <button
            disabled={(page + 1) * 20 >= changes.length}
            onClick={() => setPage((n) => n + 1)}
            aria-label="Next changes"
          >
            <ArrowRight />
          </button>
        </div>
      )}
    </Dialog>
  )
}
export function Guide({ onBench }: { onBench: () => void }) {
  const [jobs, setJobs] = useState('2'),
    [minutes, setMinutes] = useState('75'),
    [rate, setRate] = useState('35')
  const cost = ((Number(jobs) * Number(minutes)) / 60) * Number(rate)
  const valid = [jobs, minutes, rate].every(
    (n) =>
      n.trim() !== '' &&
      Number.isFinite(Number(n)) &&
      Number(n) >= 0 &&
      Number(n) <= 100000,
  )
  return (
    <section className="guide">
      <button className="text-btn" onClick={onBench}>
        <ArrowLeft size={16} /> Back to packing bench
      </button>
      <p className="kicker">Operator reference</p>
      <h1>Field guide</h1>
      <p className="guide-intro">
        Take a revised store allocation from a spreadsheet to a checked box.
      </p>
      <div className="guide-columns">
        <article className="card guide-card">
          <h2>Run a campaign</h2>
          <h3>Start from the retailer’s sheet</h3>
          <p>
            Import a CSV, TSV or Excel workbook. Give every destination a stable
            text ID and every component a unique name. Include an explicit zero
            for items a store does not receive. Use distinct component IDs when
            artwork versions differ.
          </p>
          <a href="./sample-initial.csv" download>
            <FileSpreadsheet size={16} /> Download initial example CSV
          </a>
          <h3>Approve the allocation</h3>
          <p>
            Check the quantities and addresses with the retailer. Issuing a
            release saves a dated copy. Open a store in the queue to verify its
            kit and mark it packed.
          </p>
          <h3>Handle a revised order</h3>
          <p>
            Import the complete replacement sheet using the same IDs. Review
            additions, removals and destination changes. A missing store
            withdraws that kit. Changed packed kits return to the bench for a
            recheck.
          </p>
          <a href="./sample-revision.csv" download>
            <Download size={16} /> Download example revision CSV
          </a>
          <h3>Hand off the work</h3>
          <p>
            Export the full packet or correction slips. Correction slips
            describe changes since the selected release’s predecessor. Finish
            outstanding instructions before starting the next round. Check
            removed kits in release history.
          </p>
        </article>
        <div>
          <article className="card guide-card">
            <h2>Estimate the time saved</h2>
            <p>
              Enter measured coordinator time after subtracting any extra bench
              work. The starting figures are illustrative.
            </p>
            <div className="calculator">
              {[
                ['Jobs per month', jobs, setJobs],
                ['Minutes saved per job', minutes, setMinutes],
                ['Loaded hourly cost ($)', rate, setRate],
              ].map(([label, value, fn]) => (
                <label className="field" key={String(label)}>
                  {String(label)}
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    step="any"
                    value={String(value)}
                    onChange={(e) =>
                      (fn as (v: string) => void)(e.target.value)
                    }
                  />
                </label>
              ))}
            </div>
            <div className="guide-result" aria-live="polite">
              <strong>
                {valid
                  ? cost.toLocaleString('en-US', {
                      style: 'currency',
                      currency: 'USD',
                      maximumFractionDigits: 2,
                    })
                  : '—'}
              </strong>
              <span>
                {valid
                  ? 'monthly labor capacity'
                  : 'Enter a nonnegative value in each field.'}
              </span>
            </div>
          </article>
          <article className="card guide-card">
            <h2>Workspace &amp; backups</h2>
            <p>
              One browser holds the active campaign. Export a backup before
              clearing browser data, switching campaigns or moving devices.
              Printed packets and exports may contain customer addresses. Team
              members can use the printed handoff while one coordinator records
              packing status.
            </p>
            <a
              href="https://github.com/blucat1/collatebench/blob/main/docs/RESEARCH.md"
              target="_blank"
              rel="noreferrer"
            >
              Read the market research <ChevronRight size={16} />
            </a>
          </article>
        </div>
      </div>
    </section>
  )
}
export function DeltaBadges({ changes }: { changes: StoreChange[] }) {
  const { add, remove } = changeTotals(changes)
  return (
    <div className="delta-badges">
      <span>
        <Plus size={14} />
        {count(add)} to add
      </span>
      <span>
        <Minus size={14} />
        {count(remove)} to remove
      </span>
    </div>
  )
}

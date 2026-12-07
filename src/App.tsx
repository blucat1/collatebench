import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  Boxes,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  FileClock,
  FilePlus2,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  History as HistoryIcon,
  Layers3,
  ListChecks,
  MapPin,
  Package,
  PackageCheck,
  Plus,
  Search,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react'
import { diffAllocations, issueRelease, parseBackup } from './domain'
import { demoCampaign, sampleNext } from './sample'
import { readWorkspace, saveWorkspace } from './storage'
import type { Campaign, PackStatus, Pending } from './types'
import {
  ChangeLines,
  count,
  DeltaBadges,
  fmtDate,
  Guide,
  History,
  pieces,
  Review,
  rev,
  StateTag,
  states,
  StoreDetail,
  sum,
} from './Views'
import Dialog, { WorkspaceError } from './Dialog'
import './app.css'

const ImportPanel = lazy(() => import('./ImportPanel'))
const OutputPanel = lazy(() => import('./OutputPanel'))
type Pane =
  'new' | 'revise' | 'export' | 'history' | 'menu' | 'restore' | 'demo' | null
type Filter = PackStatus | 'all'
const empty = { items: [], stores: [] }
const pageLength = 10

export default function App() {
  const [campaign, setCampaign] = useState<Campaign>(demoCampaign)
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false)
  const [storageError, setStorageError] = useState(''),
    [notice, setNotice] = useState('')
  const token = useRef<string | undefined>(undefined),
    locked = useRef(false)
  const [view, setView] = useState<'bench' | 'guide'>('bench')
  const [pane, setPane] = useState<Pane>(null)
  const [preview, setPreview] = useState<{
    pending: Pending
    title?: string
  } | null>(null)
  const [restore, setRestore] = useState<Campaign | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState<Filter>('all'),
    [page, setPage] = useState(0)
  const restoreInput = useRef<HTMLInputElement>(null)
  const [highlight, setHighlight] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    readWorkspace()
      .then((record) => {
        if (!alive || !record) return
        const saved = parseBackup(JSON.stringify(record.campaign))
        token.current = record.token
        setCampaign(saved)
      })
      .catch(() => {
        if (alive)
          setStorageError(
            'The device workspace could not be read. To avoid losing saved work, restore a backup or try opening this site again before editing.',
          )
      })
      .finally(() => {
        if (alive) setReady(true)
      })
    return () => {
      alive = false
    }
  }, [])
  async function persist(next: Campaign, message: string) {
    if (!ready || locked.current) return false
    locked.current = true
    setBusy(true)
    try {
      token.current = await saveWorkspace(next, token.current)
      setCampaign(next)
      setNotice(message)
      setStorageError('')
      return true
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? error.message
          : 'Could not save on this device.',
      )
      return false
    } finally {
      locked.current = false
      setBusy(false)
    }
  }
  const latest = campaign.releases.at(-1)!,
    prior = campaign.releases.at(-2)
  const allocation = latest.allocation
  const changes = useMemo(
    () => diffAllocations(prior?.allocation ?? empty, allocation),
    [prior, allocation],
  )
  const changedMap = useMemo(
    () => new Map(changes.map((c) => [c.id, c])),
    [changes],
  )
  const stateCounts = { open: 0, packed: 0, recheck: 0 }
  for (const status of Object.values(campaign.status)) stateCounts[status]++
  const filtered = useMemo(() => {
    const needle = search.toLocaleLowerCase().trim()
    return allocation.stores.filter(
      (s) =>
        (filter === 'all' || campaign.status[s.id] === filter) &&
        (!needle ||
          [s.id, s.name, s.address].some((x) =>
            x.toLocaleLowerCase().includes(needle),
          )),
    )
  }, [allocation, campaign.status, search, filter])
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / pageLength) - 1),
  )
  const shown = filtered.slice(
    currentPage * pageLength,
    (currentPage + 1) * pageLength,
  )
  const selected = allocation.stores.find((s) => s.id === active)
  const changed = highlight ? changedMap.get(highlight) : undefined
  const disabled = !ready || busy
  function clearFilters() {
    setActive(null)
    setHighlight(null)
    setFilter('all')
    setSearch('')
    setPage(0)
  }
  async function handleIssue() {
    if (!preview) return
    try {
      const base: Campaign = preview.title
        ? {
            schema: 1,
            title: preview.title,
            demo: false,
            status: {},
            releases: [],
          }
        : campaign
      const next = issueRelease(base, preview.pending)
      if (
        await persist(
          next,
          rev(next.releases.at(-1)!.number) +
            ' issued. The packing queue is up to date.',
        )
      ) {
        setPreview(null)
        clearFilters()
      }
    } catch (error) {
      setStorageError(
        error instanceof Error ? error.message : 'Could not issue.',
      )
    }
  }
  async function handleBackup(file?: File) {
    if (!file) return
    try {
      if (file.size > 48 * 1024 * 1024)
        throw new Error('Backup exceeds the 48 MB import limit.')
      const loaded = parseBackup(await file.text())
      setRestore(loaded)
      setPane('restore')
    } catch (error) {
      setNotice(
        'Backup import failed. ' +
          (error instanceof Error ? error.message : 'Check the file format.'),
      )
    }
    if (restoreInput.current) restoreInput.current.value = ''
  }
  const currentStatus = campaign.status
  const labelStore =
    allocation.stores.find((s) => currentStatus[s.id] === 'recheck') ??
    allocation.stores[0]
  return (
    <WorkspaceError.Provider value={storageError}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="topbar">
        <div className="top-inner">
          <button
            className="brand"
            onClick={() => setView('bench')}
            aria-label="Collatebench packing bench"
          >
            <img src="./mark.svg" alt="" width="36" height="36" />
            <span>Collatebench</span>
          </button>
          <nav aria-label="Main navigation">
            <button
              aria-current={view === 'bench' ? 'page' : undefined}
              className={view === 'bench' ? 'chosen' : ''}
              onClick={() => setView('bench')}
            >
              Packing bench
            </button>
            <button
              aria-current={view === 'guide' ? 'page' : undefined}
              className={view === 'guide' ? 'chosen' : ''}
              onClick={() => setView('guide')}
            >
              Field guide
            </button>
          </nav>
          <button
            className="workspace-btn"
            disabled={disabled}
            onClick={() => setPane('menu')}
            aria-label="Manage local workspace"
          >
            <HardDrive size={16} />
            <span>Local workspace</span>
            <ChevronDown size={14} />
          </button>
        </div>
      </header>
      <main id="main" className="container">
        {storageError && (
          <div role="alert" className="alert">
            {storageError}
          </div>
        )}
        {notice && (
          <div role="status" className="notice">
            {notice}
            <button aria-label="Dismiss message" onClick={() => setNotice('')}>
              <X size={15} />
            </button>
          </div>
        )}
        {view === 'guide' ? (
          <Guide onBench={() => setView('bench')} />
        ) : (
          <>
            <div className="breadcrumb">
              <span>Packing bench</span>
              <ChevronRight size={13} />
              <span>Active campaign</span>
              <button
                className="new-link"
                disabled={disabled}
                onClick={() => setPane('new')}
              >
                <Plus size={15} />
                New campaign
              </button>
            </div>
            <section className="hero">
              <div className="hero-content">
                <div className="hero-meta">
                  <span className="live-label">
                    <i />
                    Active release
                  </span>
                  <span>{rev(latest.number)}</span>
                  {campaign.demo && <span>Fictional demo</span>}
                </div>
                <h1>{campaign.title}</h1>
                <p>
                  {stateCounts.recheck
                    ? count(stateCounts.recheck) +
                      (stateCounts.recheck === 1
                        ? ' previously packed kit needs'
                        : ' previously packed kits need') +
                      ' a recheck after this release.'
                    : stateCounts.open
                      ? count(stateCounts.open) +
                        (stateCounts.open === 1
                          ? ' store kit is'
                          : ' store kits are') +
                        ' ready for packing and verification.'
                      : 'Every store kit in the current release is marked packed.'}
                </p>
                <div className="hero-actions">
                  <button
                    className="btn lime"
                    disabled={disabled}
                    onClick={() => setPane('revise')}
                  >
                    <Upload size={17} />
                    Import revision
                  </button>
                  <button
                    className="btn pale"
                    disabled={disabled}
                    onClick={() => setPane('export')}
                  >
                    <ArrowDownToLine size={17} />
                    Export packet
                  </button>
                </div>
              </div>
              {labelStore && (
                <div
                  className="hero-art"
                  aria-label={
                    'Packing label preview for ' +
                    (labelStore.name || labelStore.id)
                  }
                >
                  <div className="back-sheet">
                    <div className="wave" />
                  </div>
                  <div className="mid-sheet">
                    <div className="mid-dot" />
                  </div>
                  <div className="front-sheet">
                    <div className="label-head">
                      <Layers3 size={19} />
                      <span>Store kit</span>
                      <b>{rev(latest.number)}</b>
                    </div>
                    <div className="label-body">
                      <div>
                        <small>Destination</small>
                        <b>{labelStore.name || labelStore.id}</b>
                        <span>#{labelStore.id}</span>
                      </div>
                      <div className="label-shape" />
                    </div>
                    <div className="label-foot">
                      <span>{count(pieces(labelStore))} pieces</span>
                      <span>
                        {
                          allocation.items.filter(
                            (i) => labelStore.quantities[i] > 0,
                          ).length
                        }{' '}
                        components
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </section>
            <section className="metrics" aria-label="Campaign totals">
              {[
                {
                  label: 'Destinations',
                  value: count(allocation.stores.length),
                  sub: 'store kits',
                  icon: MapPin,
                },
                {
                  label: 'Allocated pieces',
                  value: count(sum(allocation)),
                  sub: count(allocation.items.length) + ' components',
                  icon: Boxes,
                },
                {
                  label: 'Packed kits',
                  value: count(stateCounts.packed),
                  sub: 'of ' + count(allocation.stores.length) + ' checked',
                  icon: PackageCheck,
                },
                {
                  label: 'Needs recheck',
                  value: count(stateCounts.recheck),
                  sub: 'previously packed',
                  icon: ListChecks,
                },
              ].map(({ label, value, sub, icon: Icon }) => (
                <div className="metric" key={label}>
                  <div className="metric-label">
                    <Icon size={17} />
                    {label}
                  </div>
                  <div className="metric-main">
                    <b>{value}</b>
                    <small>{sub}</small>
                  </div>
                </div>
              ))}
            </section>
            <div className="work-grid">
              <section className="card queue">
                <div className="card-heading">
                  <div>
                    <h2>Packing queue</h2>
                  </div>
                  <span className="small-mono">
                    {count(allocation.stores.length)} stores
                  </span>
                </div>
                <div className="filters">
                  <label className="search">
                    <Search size={17} />
                    <input
                      type="search"
                      placeholder="Search stores"
                      aria-label="Search stores"
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value)
                        setPage(0)
                      }}
                    />
                  </label>
                  <label className="filter">
                    <SlidersHorizontal size={15} />
                    <select
                      aria-label="Filter packing status"
                      value={filter}
                      onChange={(e) => {
                        setFilter(e.target.value as Filter)
                        setPage(0)
                      }}
                    >
                      <option value="all">All statuses</option>
                      {Object.entries(states).map(([key, text]) => (
                        <option value={key} key={key}>
                          {text}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="queue-head" aria-hidden="true">
                  <span>Destination</span>
                  <span>Pieces</span>
                  <span>Status</span>
                  <span />
                </div>
                <div className="queue-list">
                  {shown.map((s) => (
                    <button
                      className="store-row"
                      key={s.id}
                      onClick={() => setActive(s.id)}
                    >
                      <span className="store-name">
                        <span className="store-icon">
                          <Package size={19} />
                        </span>
                        <span>
                          <b>{s.name || 'Store ' + s.id}</b>
                          <small>#{s.id}</small>
                        </span>
                      </span>
                      <span className="num">{count(pieces(s))}</span>
                      <StateTag status={currentStatus[s.id]} />
                      <ChevronRight size={16} />
                    </button>
                  ))}
                </div>
                {shown.length === 0 && (
                  <div className="empty">
                    <Search size={23} />
                    <p>No stores match these filters.</p>
                    <button className="text-btn" onClick={clearFilters}>
                      Clear filters
                    </button>
                  </div>
                )}
                {filtered.length > pageLength && (
                  <div className="paginator">
                    <button
                      disabled={currentPage === 0}
                      aria-label="Previous stores"
                      onClick={() => setPage(currentPage - 1)}
                    >
                      <ArrowLeft size={16} />
                    </button>
                    <span>
                      Page {currentPage + 1} of{' '}
                      {Math.ceil(filtered.length / pageLength)}
                    </span>
                    <button
                      disabled={
                        (currentPage + 1) * pageLength >= filtered.length
                      }
                      aria-label="Next stores"
                      onClick={() => setPage(currentPage + 1)}
                    >
                      <ArrowRight size={16} />
                    </button>
                  </div>
                )}
              </section>
              <aside className="sidebar">
                <section className="card release-card">
                  <div className="card-heading">
                    <div>
                      <h2>Release changes</h2>
                    </div>
                    <span className="release-icon">
                      <FileClock size={22} />
                    </span>
                  </div>
                  <div className="release-meta">
                    <span className="revision">{rev(latest.number)}</span>
                    <span>{fmtDate(latest.issuedAt)}</span>
                  </div>
                  <p className="release-copy">
                    {count(changes.length)}{' '}
                    {changes.length === 1 ? 'destination' : 'destinations'}{' '}
                    {prior
                      ? 'changed since ' + rev(prior.number)
                      : 'in the initial allocation'}
                    .
                  </p>
                  <DeltaBadges changes={changes} />
                  <div className="changed-list">
                    {changes.slice(0, 4).map((c) => (
                      <button key={c.id} onClick={() => setHighlight(c.id)}>
                        <span className={'change-dot ' + c.kind} />
                        <span>{c.after?.name || c.before?.name || c.id}</span>
                        <small>{c.kind}</small>
                      </button>
                    ))}
                  </div>
                  <button
                    className="text-btn"
                    onClick={() => setPane('history')}
                  >
                    <HistoryIcon size={16} />
                    View release history
                  </button>
                </section>
                {campaign.demo && (
                  <section className="demo-card">
                    <div className="demo-icon">
                      <FileSpreadsheet size={19} />
                    </div>
                    <div>
                      <h3>Try a revised order</h3>
                      <p>
                        Preview a fictional retailer’s changes before issuing a
                        release.
                      </p>
                      <button
                        className="text-btn"
                        disabled={disabled || latest.number !== 2}
                        onClick={() => setPreview({ pending: sampleNext() })}
                      >
                        {latest.number === 2
                          ? 'Preview sample revision'
                          : 'Sample revision issued'}{' '}
                        {latest.number === 2 && <ChevronRight size={14} />}
                      </button>
                    </div>
                  </section>
                )}
              </aside>
            </div>
          </>
        )}
      </main>
      <footer className="site-footer">
        <span>
          <Layers3 size={16} /> Collatebench
        </span>
        <button
          onClick={() => {
            setView('guide')
            window.scrollTo({ top: 0, behavior: 'instant' })
          }}
        >
          Operator field guide
        </button>
        <a
          href="https://github.com/blucat1/collatebench"
          rel="noreferrer"
          target="_blank"
        >
          Source &amp; research
        </a>
      </footer>
      <input
        className="visually-hidden"
        aria-label="Restore campaign backup"
        tabIndex={-1}
        type="file"
        ref={restoreInput}
        accept=".json,application/json"
        onChange={(e) => {
          void handleBackup(e.target.files?.[0])
        }}
      />
      <Suspense
        fallback={
          <div role="status" className="loading">
            Opening workspace tool…
          </div>
        }
      >
        {(pane === 'new' || pane === 'revise') && (
          <ImportPanel
            mode={pane}
            currentTitle={campaign.title}
            onCancel={() => setPane(null)}
            onReady={(pending, title) => {
              setPreview({ pending, title: pane === 'new' ? title : undefined })
              setPane(null)
            }}
          />
        )}
        {pane === 'export' && (
          <OutputPanel campaign={campaign} onClose={() => setPane(null)} />
        )}
      </Suspense>
      {pane === 'history' && (
        <History campaign={campaign} onClose={() => setPane(null)} />
      )}
      {pane === 'menu' && (
        <Dialog title="Local workspace" onClose={() => setPane(null)}>
          <p className="modal-hint">
            The active campaign is stored in this browser. Export a backup to
            move it to another device.
          </p>
          <div className="menu-list">
            <button onClick={() => setPane('new')}>
              <FilePlus2 />
              New campaign
              <ChevronRight />
            </button>
            <button onClick={() => setPane('export')}>
              <Download />
              Export packet or backup
              <ChevronRight />
            </button>
            <button
              onClick={() => {
                setPane(null)
                restoreInput.current?.click()
              }}
            >
              <FolderOpen />
              Restore a backup
              <ChevronRight />
            </button>
            <button onClick={() => setPane('demo')}>
              <ClipboardList />
              Load fictional demo
              <ChevronRight />
            </button>
          </div>
        </Dialog>
      )}
      {pane === 'demo' && (
        <Dialog title="Load fictional demo?" onClose={() => setPane(null)}>
          <p>
            This replaces the active workspace with the original sample
            campaign. Export a backup first to keep your changes.
          </p>
          <footer className="dialog-actions">
            <button className="btn secondary" onClick={() => setPane(null)}>
              Cancel
            </button>
            <button
              className="btn primary"
              disabled={disabled}
              onClick={async () => {
                if (await persist(demoCampaign(), 'Fictional demo loaded.')) {
                  clearFilters()
                  setView('bench')
                  setPane(null)
                }
              }}
            >
              Load demo
            </button>
          </footer>
        </Dialog>
      )}
      {pane === 'restore' && restore && (
        <Dialog title="Restore this campaign?" onClose={() => setPane(null)}>
          <p>
            <b>{restore.title}</b> contains {restore.releases.length} approved
            releases. Restoring replaces the current campaign and its packing
            status on this device.
          </p>
          <footer className="dialog-actions">
            <button className="btn secondary" onClick={() => setPane(null)}>
              Cancel
            </button>
            <button
              className="btn primary"
              disabled={disabled}
              onClick={async () => {
                if (await persist(restore, 'Campaign restored from backup.')) {
                  clearFilters()
                  setView('bench')
                  setPane(null)
                  setRestore(null)
                }
              }}
            >
              Restore campaign
            </button>
          </footer>
        </Dialog>
      )}
      {preview && (
        <Review
          campaign={campaign}
          pending={preview.pending}
          newTitle={preview.title}
          busy={busy}
          onIssue={() => void handleIssue()}
          onClose={() => setPreview(null)}
        />
      )}
      {selected && (
        <StoreDetail
          store={selected}
          status={currentStatus[selected.id]}
          release={latest}
          change={changedMap.get(selected.id)}
          busy={busy}
          onClose={() => setActive(null)}
          onStatus={async (status) => {
            if (
              await persist(
                {
                  ...campaign,
                  status: { ...campaign.status, [selected.id]: status },
                },
                (selected.name || selected.id) +
                  ' marked ' +
                  states[status].toLowerCase() +
                  '.',
              )
            )
              setActive(null)
          }}
        />
      )}
      {changed && (
        <Dialog
          title={changed.after?.name || changed.before?.name || changed.id}
          onClose={() => setHighlight(null)}
        >
          <div className="detail-meta">
            Store #{changed.id} · {rev(latest.number)} · {changed.kind}
          </div>
          <ChangeLines change={changed} />
          {changed.after && (
            <footer className="dialog-actions">
              <button
                className="btn primary"
                onClick={() => {
                  setActive(changed.id)
                  setHighlight(null)
                }}
              >
                Open full kit
              </button>
            </footer>
          )}
        </Dialog>
      )}
    </WorkspaceError.Provider>
  )
}

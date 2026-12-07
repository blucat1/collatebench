import { useEffect, useRef, useState } from 'react'
import {
  inferRoles,
  maxFileBytes,
  openWorkbook,
  parseDelimited,
  readAllocation,
  roles,
} from './importer'
import type { Grid, Role, SourceFile } from './importer'
import type { Pending } from './types'
import './import.css'

interface Props {
  mode: 'new' | 'revise'
  onCancel: () => void
  onReady: (pending: Pending, title: string) => void
  currentTitle: string
}

function message(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'This spreadsheet could not be read.'
}

export default function ImportPanel({
  mode,
  onCancel,
  onReady,
  currentTitle,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const selectFile = useRef<HTMLInputElement>(null)
  const uploadRun = useRef(0)
  const [source, setSource] = useState<SourceFile | null>(null)
  const [filename, setFilename] = useState('')
  const [sheet, setSheet] = useState(0)
  const [grid, setGrid] = useState<Grid | null>(null)
  const [mapping, setMapping] = useState<Role[]>([])
  const [title, setTitle] = useState(mode === 'revise' ? currentTitle : '')
  const [pasted, setPasted] = useState('')
  const [pasteOpen, setPasteOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const firstStep = !source

  useEffect(() => {
    const node = dialog.current
    if (!node) return
    const previous = document.activeElement
    node.showModal()
    return () => {
      uploadRun.current += 1
      node.close()
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus()
    }
  }, [])

  function showSheet(file: SourceFile, index: number) {
    setSheet(index)
    setGrid(null)
    setMapping([])
    setError('')
    try {
      const data = file.read(index)
      setGrid(data)
      setMapping(inferRoles(data))
    } catch (e) {
      setError(message(e))
    }
  }

  function accept(file: SourceFile, name: string) {
    setSource(file)
    setFilename(name)
    if (mode === 'new' && !title.trim() && name !== 'Pasted spreadsheet') {
      setTitle(
        name
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .slice(0, 100),
      )
    }
    showSheet(file, 0)
    dialog.current?.scrollTo(0, 0)
  }

  async function upload(file: File) {
    const run = ++uploadRun.current
    setBusy(true)
    setError('')
    try {
      if (file.size > maxFileBytes)
        throw new Error('Use a spreadsheet smaller than 5 MB.')
      const extension = file.name.split('.').pop()?.toLowerCase()
      let data: SourceFile
      if (extension === 'xlsx') {
        data = await openWorkbook(await file.arrayBuffer())
      } else if (
        extension === 'csv' ||
        extension === 'tsv' ||
        extension === 'txt'
      ) {
        const parsed = parseDelimited(await file.text())
        data = { sheets: [], read: () => parsed }
      } else {
        throw new Error('Choose a CSV, TSV or Excel .xlsx file.')
      }
      if (run === uploadRun.current) accept(data, file.name)
    } catch (e) {
      if (run === uploadRun.current) setError(message(e))
    } finally {
      if (run === uploadRun.current) setBusy(false)
    }
  }

  function paste() {
    uploadRun.current += 1
    setBusy(false)
    setError('')
    try {
      const parsed = parseDelimited(pasted)
      accept({ sheets: [], read: () => parsed }, 'Pasted spreadsheet')
    } catch (e) {
      setError(message(e))
    }
  }

  function review() {
    if (!grid) return
    setError('')
    try {
      if (!title.trim()) throw new Error('Give your campaign a name.')
      const allocation = readAllocation(grid, mapping)
      const sheetName = source?.sheets[sheet]
      onReady(
        {
          allocation,
          source: sheetName ? `${filename} · ${sheetName}` : filename,
        },
        title.trim(),
      )
    } catch (e) {
      setError(message(e))
    }
  }

  function back() {
    setSource(null)
    setGrid(null)
    setFilename('')
    setError('')
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="import-title"
      className="import-dialog"
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <div className="import-content">
        <header className="import-head">
          <div>
            <h2 id="import-title">
              {firstStep
                ? mode === 'revise'
                  ? 'Import a revision'
                  : 'Start a campaign'
                : 'Match your columns'}
            </h2>
            <p>
              {firstStep
                ? 'Use one row per store and one quantity column per item.'
                : 'Check the column roles before reviewing your allocation.'}
            </p>
          </div>
          <button
            type="button"
            className="import-close"
            onClick={onCancel}
            aria-label="Close import"
          >
            ×
          </button>
        </header>
        {mode === 'new' && (
          <label className="import-field">
            Campaign name
            <input
              type="text"
              maxLength={100}
              placeholder="e.g. Spring store rollout"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        )}
        {firstStep ? (
          <>
            <div
              className={`import-drop${dragging ? ' is-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                  setDragging(false)
              }}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                const file = e.dataTransfer.files[0]
                if (file) void upload(file)
              }}
            >
              <svg
                viewBox="0 0 24 24"
                width="30"
                height="30"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
              </svg>
              <button
                type="button"
                className="btn secondary"
                onClick={() => selectFile.current?.click()}
                disabled={busy}
              >
                {busy ? 'Reading file…' : 'Choose spreadsheet'}
              </button>
              <span>or drop a CSV, TSV or XLSX file · 5 MB max</span>
              <input
                ref={selectFile}
                type="file"
                accept=".csv,.tsv,.txt,.xlsx"
                aria-label="Upload spreadsheet"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void upload(file)
                }}
              />
            </div>
            <div className="import-alternative">
              <button
                type="button"
                className="import-link"
                aria-expanded={pasteOpen}
                onClick={() => setPasteOpen(!pasteOpen)}
              >
                {pasteOpen ? 'Hide paste field' : 'Paste spreadsheet rows'}
              </button>
              <a
                href={`${import.meta.env.BASE_URL}sample-${mode === 'revise' ? 'revision' : 'initial'}.csv`}
                download
              >
                Download sample CSV
              </a>
            </div>
            {pasteOpen && (
              <div className="import-paste">
                <label className="import-field">
                  Spreadsheet rows, including the header
                  <textarea
                    rows={5}
                    placeholder={
                      'Store ID,Poster,Counter card\n001,2,0\n002,1,3'
                    }
                    value={pasted}
                    onChange={(e) => setPasted(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={paste}
                  disabled={!pasted.trim() || busy}
                >
                  Read pasted rows
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="import-metadata">
              <div>
                <span>Source file</span>
                <strong>{filename}</strong>
              </div>
              {source.sheets.length > 1 && (
                <label className="import-field">
                  Worksheet
                  <select
                    aria-label="Worksheet"
                    value={sheet}
                    onChange={(e) => showSheet(source, Number(e.target.value))}
                  >
                    {source.sheets.map((name, i) => (
                      <option key={name} value={i}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {grid && (
              <>
                <div className="import-mapping">
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Source column</th>
                        <th scope="col">First row</th>
                        <th scope="col">Import as</th>
                      </tr>
                    </thead>
                    <tbody>
                      {grid.headers.map((col, i) => (
                        <tr key={i}>
                          <th scope="row">
                            {col.text || `Untitled column ${i + 1}`}
                          </th>
                          <td>{grid.rows[0]?.cells[i]?.text || '—'}</td>
                          <td>
                            <select
                              aria-label={`Role for column ${i + 1}: ${col.text || 'untitled'}`}
                              value={mapping[i]}
                              onChange={(e) => {
                                const value = e.target.value as Role
                                setMapping((previous) =>
                                  previous.map((role, j) =>
                                    i === j ? value : role,
                                  ),
                                )
                                setError('')
                              }}
                            >
                              {roles.map((role) => (
                                <option key={role.value} value={role.value}>
                                  {role.label}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="import-note">
                  {grid.rows.length.toLocaleString()} source{' '}
                  {grid.rows.length === 1 ? 'row' : 'rows'}. Use 0 for items a
                  store does not receive. A blank quantity needs confirmation.
                </p>
              </>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="import-error">
            {error}
          </p>
        )}
        <footer className="import-actions">
          <button
            type="button"
            className="btn secondary"
            onClick={firstStep ? onCancel : back}
          >
            {firstStep ? 'Cancel' : 'Choose another file'}
          </button>
          {!firstStep && (
            <button
              type="button"
              className="btn primary"
              disabled={!grid}
              onClick={review}
            >
              Review allocation
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
}

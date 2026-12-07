import { useId, useMemo, useState } from 'react'
import {
  Archive,
  ArrowUpRight,
  Download,
  FileText,
  PackageCheck,
  RotateCcw,
} from 'lucide-react'
import Dialog from './Dialog'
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
} from './exports'
import type { Campaign } from './types'
import './output.css'

function openFile(
  body: string | Uint8Array,
  type: string,
  filename: string,
  preview = false,
) {
  const blob = new Blob(
    [typeof body === 'string' ? body : Uint8Array.from(body).buffer],
    { type },
  )
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  if (preview) {
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  } else link.download = filename
  // Keep activation and navigation in the original click, including on Safari.
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
type OutputFile =
  | 'packing'
  | 'corrections'
  | 'reconciliation'
  | 'changesCsv'
  | 'allocationCsv'
  | 'reconciliationCsv'
  | 'zip'
  | 'backup'

export default function OutputPanel({
  campaign,
  onClose,
}: {
  campaign: Campaign
  onClose: () => void
}) {
  const latest = campaign.releases.at(-1)?.number
  const [number, setNumber] = useState(latest)
  const [error, setError] = useState('')
  const selectId = useId()
  const packet = useMemo(
    () => (number ? buildReleasePacket(campaign, number) : undefined),
    [campaign, number],
  )
  function exportFile(file: OutputFile, preview = false) {
    setError('')
    try {
      const stem = exportStem(campaign.title)
      if (file === 'backup') {
        openFile(
          campaignBackup(campaign),
          'application/json;charset=utf-8',
          stem + '-backup.json',
        )
        return
      }
      if (!packet) return
      const prefix = stem + '-r' + packet.release.number
      if (file === 'zip') {
        openFile(packetZip(packet), 'application/zip', prefix + '-packet.zip')
        return
      }
      const files = {
        packing: [packingHtml, 'packing-slips.html'],
        corrections: [correctionsHtml, 'correction-slips.html'],
        reconciliation: [reconciliationHtml, 'reconciliation.html'],
        changesCsv: [changesCsv, 'changes.csv'],
        allocationCsv: [allocationCsv, 'allocation.csv'],
        reconciliationCsv: [reconciliationCsv, 'reconciliation.csv'],
      } as const
      const [generate, suffix] = files[file]
      const mime = suffix.endsWith('.html') ? 'text/html' : 'text/csv'
      openFile(
        generate(packet),
        mime + ';charset=utf-8',
        prefix + '-' + suffix,
        preview,
      )
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'The export failed. Try an individual document.',
      )
    }
  }
  const printRows = [
    {
      kind: 'packing',
      label: 'Full packing slips',
      detail: 'A slip for each destination with its full kit quantities.',
      icon: PackageCheck,
    },
    ...(packet?.previous
      ? [
          {
            kind: 'corrections',
            label: 'Correction slips',
            detail: 'Packing instructions for changed destinations only.',
            icon: RotateCcw,
          },
        ]
      : []),
    {
      kind: 'reconciliation',
      label: 'Release reconciliation',
      detail: 'Item totals and the change in allocated pieces.',
      icon: FileText,
    },
  ] as const
  return (
    <Dialog title="Export release" onClose={onClose}>
      <div className="export-body">
        {packet ? (
          <>
            <div className="export-selection">
              <label htmlFor={selectId}>Issued release</label>
              <select
                id={selectId}
                value={number}
                onChange={(event) => {
                  setNumber(Number(event.target.value))
                  setError('')
                }}
              >
                {[...campaign.releases].reverse().map((release) => (
                  <option key={release.number} value={release.number}>
                    R{release.number} · {release.source}
                    {release.number === latest ? ' (latest)' : ''}
                  </option>
                ))}
              </select>
              <small>
                {packet.release.allocation.stores.length.toLocaleString()}{' '}
                destinations · {packet.totals.after.toLocaleString()} pieces
                {packet.previous
                  ? ' · changes from R' + packet.previous.number
                  : ' · initial allocation'}
                {packet.historical ? ' · historical release' : ''}
              </small>
            </div>
            <div className="export-bundle">
              <div>
                <strong>Release packet</strong>
                <span>Printable sheets and audit CSV files.</span>
              </div>
              <button className="btn primary" onClick={() => exportFile('zip')}>
                <Archive size={15} aria-hidden="true" /> Download ZIP
              </button>
            </div>
            <section
              className="export-section"
              aria-label="Print and save individual sheets"
            >
              <h3>Printable sheets</h3>
              <p>
                Open a sheet, then choose Print or Save as PDF in your browser.
              </p>
              {printRows.map(({ kind, label, detail, icon: Icon }) => (
                <div className="export-doc" key={kind}>
                  <Icon size={18} aria-hidden="true" />
                  <div>
                    <strong>{label}</strong>
                    <span>{detail}</span>
                  </div>
                  <button
                    className="export-open"
                    aria-label={'Open ' + label.toLowerCase() + ' in a new tab'}
                    onClick={() => exportFile(kind as OutputFile, true)}
                  >
                    Open <ArrowUpRight size={13} aria-hidden="true" />
                  </button>
                  <button
                    className="export-save"
                    aria-label={'Download ' + label.toLowerCase() + ' as HTML'}
                    onClick={() => exportFile(kind as OutputFile)}
                  >
                    <Download size={15} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </section>
            <section className="export-section" aria-label="Audit CSV files">
              <h3>Audit CSV files</h3>
              <p>Import store IDs as text to preserve leading zeros.</p>
              <div className="export-csv">
                <button onClick={() => exportFile('allocationCsv')}>
                  Allocation CSV
                </button>
                {packet.previous && (
                  <button onClick={() => exportFile('changesCsv')}>
                    Changes CSV
                  </button>
                )}
                <button onClick={() => exportFile('reconciliationCsv')}>
                  Reconciliation CSV
                </button>
              </div>
            </section>
          </>
        ) : (
          <p>Issue a release to generate its packet.</p>
        )}
        {latest && (
          <div className="export-backup">
            <div>
              <strong>Campaign backup</strong>
              <span>All releases and current packing statuses.</span>
            </div>
            <button onClick={() => exportFile('backup')}>
              <Download size={14} aria-hidden="true" /> Save JSON
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="export-error">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}

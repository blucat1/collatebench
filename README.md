# Collatebench

Collatebench helps print-shop coordinators handle a revised retail kit order after packing has started. Import the retailer's full store-by-component sheet, compare it to the last approved release, then give the packing bench instructions for the affected destinations. [Open the public application](https://blucat1.github.io/collatebench/)

## Try it in two minutes

1. Open the fictional Spring retail kits campaign. The second approved release has eight destinations and 206 pieces. Open North Loop, compare its change with the full kit, and confirm the corrected box.
2. Select **Preview sample revision**. Ballard needs four fewer hang tags, Pearl District needs one more poster, West End has a different address, and Silver Lake has been withdrawn. Review and issue R03. Changed packed kits return to the queue for a recheck.
3. Open **Export packet**. Download the release ZIP, or open correction slips and use the browser's Print or Save as PDF. Use the release selector to retrieve an older packet.
4. Select **New campaign** to work with your own data. **Field guide** has an initial sheet and a corresponding revision for practice. **Local workspace** provides backup, restore and demo reset.

## Intended use

One coordinator owns the digital packing status. Store IDs match destinations across releases. Every import describes the **entire replacement order**. Missing destinations are withdrawn, absent items are retired, and blank quantity cells require a decision before release. To represent replacement artwork under an existing display name, give that version its own component ID. Check unexpected removals against the retailer’s approved order.

A full slip is an absolute target. A correction slip describes the difference from the immediately preceding release. An already-corrected box should never receive the same delta twice. Open or partially assembled boxes should be verified against full kit totals. Withdrawn stores remain visible in history and their release's correction packet. The packing status records a coordinator's manual verification. Shipment and carrier tracking are outside the workflow.

Inputs, status and release history stay in IndexedDB on this device. The app runs without accounts, external APIs, customer uploads or analytics. Clearing site data removes the workspace. Use the full JSON backup to transfer or recover it. A stale browser tab detects conflicting writes and asks the coordinator to reload. The free pilot runs on GitHub Pages.

## Spreadsheets and outputs

- CSV, TSV, pasted rows and XLSX are supported. Inspect the worksheet and role of each column before approval. Enter IDs and postal codes as text for portability. Simple Excel zero-padding is supported. Formula cells, ambiguous formats and unconfirmed counts in mapped columns require correction.
- An allocation supports up to 1,000 destinations, 200 components and 100,000 quantity cells, with at most 1,000,000 of an item per store. The workbook upload cap is 5 MiB. History and export size limits bound browser memory.
- ZIP packets include self-contained printable HTML and machine-readable allocation, signed change and reconciliation CSVs. The first release has no previous-release corrections. The JSON backup includes the campaign's entire history and current packing states.
- The project uses React, strict TypeScript, Vite, IndexedDB, Papa Parse and fflate. Spreadsheet processing, signed changes and exports run in the browser. The narrowly scoped XLSX reader handles saved values and checks compressed size before reading relevant workbook data.

## Development

Use the Node version in `.nvmrc`, then run:

```sh
npm ci
npm run dev
```

`npm run lint`, `npm test` and `npm run build` verify the source. The build includes strict typechecking. Serve the build with `npm run preview`, then run `node scripts/browser-check.mjs`. Set `CHECK_URL` for another deployment and `CHROME_PATH` if Chrome is installed in a nonstandard location. The browser test uses isolated profiles and fictional data. GitHub Actions runs the checks on push and deploys successful main-branch builds.

The decision record covers competing opportunities, incumbent workflows, buyer economics and conditions for ending the commercial experiment. [Market research](docs/RESEARCH.md) · [Observed verification](docs/TEST_REPORT.md)

Bundled libraries and font licenses are included with the distribution. [Third-party notices](public/third-party-notices.txt)

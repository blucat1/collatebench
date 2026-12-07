# Verification record

Observed December 6, 2026. Local production build on Node 24.22.0, npm 11.19.1 and Chrome for macOS. The portfolio demo includes fictional store allocations.

| Check | Observed result |
| --- | --- |
| Static verification | Strict TypeScript, ESLint, Vite production build and all 35 automated unit tests passed. npm audit reported zero known dependency vulnerabilities at the time of the check. |
| Calculation suite | Compared up to 300 stores × 90 components. Checked additions, withdrawals, renames, address-only changes, unresolved rechecks over multiple releases and immutable history. |
| Spreadsheet input | CSV and TSV mapping checks passed. A real two-worksheet XLSX created with openpyxl 3.1.5 opened in Chrome. Selected the allocation sheet, preserved numeric display ID 0007 and literal text ID 0102, ignored an irrelevant formula column and issued a release. A blank quantity blocked the next import with the exact cell reference. |
| Browser workflow | The scripted Chrome test created a campaign, approved revisions, marked kits, recovered after reload, filtered stores, checked historical exports and restored a complete JSON backup. A second stale browser tab could not overwrite a newer save. |
| Quantity reconciliation | Sample R01 had 7 destinations and 186 pieces, R02 had 8 and 206, and R03 had 7 and 182. A separate input went from 6 to 7 pieces through 5 additions and 4 removals. Decoded ZIP CSVs matched the asserted values. |
| Print output | Chrome produced an eight-page Letter PDF from eight destination slips, three pages of correction slips and one page of reconciliation for fictional R02. Historical printouts carried the historical release label. |
| Rendering and accessibility | Inspected desktop and 390-pixel mobile screenshots. Corrected a store-button accessible-name mismatch and mobile column spacing. Seven screen-level axe scans passed with zero serious or critical findings. The export dialog and three printable reports also passed their targeted axe checks. |
| Isolation | Chrome runs used temporary profiles. The backup round-tripped identically. The integrated browser check reported no application exceptions, browser console errors or same-origin HTTP errors. |

Independent reviewers covered opportunity selection, import fidelity, revision logic, operator workflow, UI accessibility and output reconciliation. Automated browser checks model one coordinator working with fictional data. Peer testing, live print-shop trials, physical packing accuracy, paid demand and commercial retention remain unverified. The app does not generate press-imposition files. Printed PDFs were checked for pagination, not run on a production press.

## Public deployment

GitHub Actions completed the clean install, lint, tests, strict build, Chrome integration suite and Pages deployment for application commit `11fb36a`. The published HTML and both sample sheets were reachable under the repository subpath. The full integration suite ran again against the public URL and passed all workflow assertions and seven serious/critical accessibility checks. [Deployment run](https://github.com/blucat1/collatebench/actions/runs/47746931455) · [Public app](https://blucat1.github.io/collatebench/)

WebKit 27.2 with an emulated iPhone viewport also opened the public site, confirmed a corrected kit, retained that state after reload, issued R03 and opened four correction sheets in a new tab without a browser exception. This was browser emulation on macOS. No physical iPhone or print-shop equipment was used.

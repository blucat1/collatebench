# Collatebench market decision

**Decision made before implementation, December 2026.** Build a public pilot for one job. An independent print-shop coordinator releases an approved location-by-item spreadsheet to the packing bench. When the retailer sends a replacement, the coordinator needs to know which boxes have changed, what to add or remove, and which completed boxes need another check. The input already exists. The measurable outcome is time to a correct revised dispatch. The buying decision belongs to the print shop owner or production manager.

## Where the opportunity came from

- Wooster Color Point describes receiving E&H Ace Hardware's requirements, printing multiple kinds of components and packing kits for 31 stores. The companies work together regularly. This establishes a regional example, not its change frequency or software budget. [Named printer and retailer](https://www.woostercolorpoint.com/blog/eh-ace-hardware-retail-print-campaign)
- Browns Print describes receiving an initial spreadsheet, final quantities and branch kitting instructions on a three-week cycle. Execuprint actually publishes the shape of its store list, distinguishes unknown quantities from zero, and describes working through revised artwork, destinations and shortages before release. These are the inputs the pilot must preserve. [Browns Print](https://fliphtml5.com/iuijk/mvgh/Animation_Browns_Print_IMA/) · [Execuprint](https://www.execuprint.com/multilocation)
- A printer described a 300-store, 90-version job. Setup took about five hours. Cutting, counting and packing took days. The operator was investigating commercial automation, which shows interest but provides no paid order for this product. No time spent on physical production is counted as recoverable software time. [Firsthand operator discussion](https://www.reddit.com/r/CommercialPrinting/comments/1q2ap5v/)
- All Points reports an outsourcing relationship with RaceTrac after incorrect kits and quantities. Their account also shows how bad store attributes can produce a perfectly reconciling but incorrect order. The customer still approves the source allocation. Crosscap reports admin savings for a substantially larger printer. The vendor's estimates cannot forecast results for a small shop. [RaceTrac case](https://www.allpointsatl.com/case-study/racetrac) · [Crosscap case](https://crosscap.com/case-studies/distropro-print-vendor-efficiency)

## Alternatives investigated before choosing

| Opportunity | Reason to investigate | Why it lost or narrowed |
| --- | --- | --- |
| Rental condition documentation | Photos can preserve a record. | Cleaners already visit. No demonstrated separate trip avoided, unmet evidence requirement or buyer. |
| Shopify payout reconciliation | Repeat accounting task with actual cash discrepancies. | Free templates and purpose-built CSV matchers address the proposed workflow. [Spreadsheet](https://www.araccountinghub.com/free-shopify-payout-reconciler-template) · [Matcher](https://reconcilecsv.com/shopify-payout-matcher/) |
| Retail blind receiving | Retailers describe real receiving problems. | The accepted count needs to update inventory. A second system risks double entry. [Merchant discussion](https://community.shopify.com/t/stocky-sunset-why-doesnt-shopify-native-po-have-the-same-functionality/638123) |
| Event rentals and show timing | Missed handoffs affect paid events. | Integrated rental and free live timing systems already serve crews. [HireHop](https://www.hirehop.com/pricing) · [Ontime](https://docs.getontime.no/) |
| Offcut optimization and apparel quoting | Waste and quote errors have cash consequences. | Mature optimizers and reusable matrices tackle the proposed job. [Linear Cutting](https://linearcutting.com/pricing/) · [Shop quoting discussion](https://www.reddit.com/r/SCREENPRINTING/comments/15mhi7z/) |
| Print imposition and store-by-store decks | Operator described manual production on precisely this kind of job. | Splitting by store can consume more sheets and press time. Shops already have inexpensive collators, Excel, and native RIP tickets. We excluded press-ready PDF generation. [File Splice, $4.99/month](https://filesplice.com/pricing/) · [Fiery job tickets](https://help.fiery.com/jobflow/2.9.1/en-us/GUID-7AF4A8C6-8973-4CE6-A350-9BAF1B89BDF4.html) · [IKSIR branch-specific output](https://iksirsuite.com/en/advantages) |
| Print kit revisions after release | Customer spreadsheets already exist and independent firms actually pack the kits. An approved baseline can be compared with a revised order and the state of each box. | Advance as a pilot. Small-shop purchase intent, revision frequency, and per-job savings remain unknown. An Excel power user can build a comparison themselves. |

## The toughest comparison

A shop can use stable store IDs, Excel lookups or Power Query, a shared status column and filtered packing slips. Dedicated slip generation is free for small batches and advertised at $19/month for higher volume. File Splice handles collating. IKSIR prepares files with branch-specific dimensions and codes. DistroPRO and printIQ handle enterprise allocations and may already own the customer's job data. A shop that can make an accurate set of changed-box instructions in a few minutes using its existing system is a poor prospect. Local processing by itself gives the vendor little pricing power. [PackingSlip.net](https://packingslip.net/) · [Spreadsheet Compare](https://xlsx.com/tools/excel-compare) · [printIQ](https://printiq.com/wp-content/uploads/2025/03/printIQ-v48.2-Release-Notes.pdf#page=6) · [DistroPRO](https://printers.crosscap.com/)

## Profitability, conditional on actual sales

The free portfolio pilot has no revenue. A future supported offer could include mapping a shop's customer files and training pack leads. Test $29/month and a per-campaign option with occasional buyers. An adjacent group-order service advertises $19/event and $49/month for shops. This is a pricing comparison, not a transaction for the pilot. [GroupOrderFlow](https://grouporderflow.com/)

At a modeled $35/hour loaded coordinator cost, two jobs saving 75 minutes each create $87.50/month of capacity. Ten minutes on each job create only $11.67. The former might justify $29; the latter would lose money for the buyer. Time only becomes economic value if it reduces paid overtime or can be redeployed. BLS reported $26.28/hour mean wages for production/planning clerks in printing in 2023, before burden. [BLS industry data](https://www.bls.gov/oes/2023/may/naics4_323100.htm)

| Seller scenario at $29/month | Monthly contribution per customer |
| --- | ---: |
| Domestic card 2.9% + $0.30, subscription processing 0.7%, $2 operations, 15 minutes support at $40/hour | $15.66 |
| Same assumptions, 30 minutes support | $5.66 |

The model excludes tax, development, general overhead, refunds and international payment differences. Stripe pricing is a reference for a future deployment. [Payments](https://stripe.com/pricing) · [Billing](https://stripe.com/billing/pricing)

A targeted acquisition test could start with independent POS-print fulfillment firms in the Printing United directory. Twenty leads at ten minutes each plus five half-hour demos cost $233 at $40/hour. Two sales and $20 onboarding per sale imply about $137 acquisition/onboarding cost per shop and 8.7 months to recover it at $15.66/month. One sale extends payback to about 16 months. At 5% monthly churn and $137 replacement cost, roughly 114 active accounts cover an illustrative $1,000/month of fixed costs. Longer support calls can wipe out that margin. [Trade directory](https://directory.printing.org/)

Census reports 15,140 US employer establishments in commercial printing excluding screen and books for 2023. These are locations across a broad industry. The number handling frequent retail kit revisions is unknown. At a purely hypothetical 2% fit, reaching 114 accounts requires roughly 38% penetration. Even at 10% fit it takes about 7.5%. There is no basis yet for a revenue forecast. [Census industry profile](https://data.census.gov/profile/323111_-_Commercial_Printing_%28except_Screen_and_Books%29?codeset=naics~323111&g=010XX00US)

## Field test and reasons to stop

1. Recruit three independent firms with recent retail kit revisions. Ask for two redacted versions of a real job, timestamps, destination counts and an account of what was already packed. Ask how many such jobs occurred in the previous 90 days.
2. Have the coordinator use their own best spreadsheet or MIS workflow first. Time preparation, discrepancy resolution and verification against an independently audited correct change list. Repeat with the pilot and count any extra shop-floor minutes. Use equivalent jobs or alternate order to limit practice bias.
3. Require zero incorrect item/location deltas, preserved leading-zero store IDs and explicit handling of removals. Check the original retailer's intent for unexpected changes. Do not count every avoided reopen as a saving unless the packing lead verifies it.
4. Seek at least two independent shops willing to pay $29 and return at the next campaign. Check whether roughly 2.5 coordinator hours a month are actually released. Retire the commercial hypothesis if revisions are rare, incumbent comparison is already fast, or live team synchronization is essential to realize savings and customers will not fund it.
5. The pilot runs in one browser with portable files and printable instructions. Multi-user approval, MIS writeback, billing, and press scheduling would require a separate investment. GitHub Pages hosts the educational demonstration. A commercial SaaS would require a suitable host. [Hosting terms](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

Public research and independent technical review inform this decision. Customer interviews, paid conversions, shop-floor trials and demonstrated profit remain outstanding.


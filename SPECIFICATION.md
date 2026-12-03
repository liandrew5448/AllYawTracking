# AllYawTracking — MVP Technical Specification

**Version:** 0.5 — Consolidated, context-first review draft  
**Status:** Version 0.5 requirements approved for implementation by the user. See IMPLEMENTATION_NOTES.md for verification status.  
**Team:** All Yaw | **Tagline:** Make the Right Choice, We'll handle what's Left.  
**Repository:** https://github.com/liandrew5448/AllYawTracking (team reports no application code; remote not independently verified).  
**Delivery:** Local classroom MVP, approximately 15-minute demonstration, due about one week after December 1, 2026 (exact deadline not supplied).

This standalone document supersedes versions 0.1–0.4 and their addenda. Read Sections 1–9 for the product and complete workflows; Sections 10–14 are the engineering reference; Sections 15–17 cover demonstration, acceptance and traceability. Each feature explains why it exists, what the manager or employee sees, what changes in the database and how the feature differs by plan. No previous spec or activity document is required to understand the intended MVP.

## 1. Product background, business context and scope

### 1.1 Problem and intended customers

AllYawTracking (AYT) is a web-based inventory assistant for small, independently owned restaurants and food-service businesses that rely on manual tracking (paper, spreadsheets, or manual counts). The team identified three related pain points: time spent on inventory work, shortages that interrupt service, and overstock/expiration that wastes ingredients and money. Activity 2's customer discovery and revised Lean Canvas emphasize affordability, simplicity and automation for nontechnical restaurant operators; Activity 3's revised pitch describes tracking ingredients and expiration, predicting supply requirements from historical orders, preparing replenishment with consent, and promoting dishes before ingredients expire. The product is not a general e-commerce storefront or a replacement for the restaurant's checkout system.

The commercial vision is a restaurant's existing POS (such as software on an iPad, cashier terminal or kiosk) sending customer orders to AYT through an authorized integration. Managers configure recipes once, so a sold dish automatically reduces the estimated ingredient stock. Historical consumption provides an explainable forecast, and the system identifies ingredients likely to remain unused at their expiration cutoff. LowYaw helps managers make manual purchasing decisions; HighYaw reduces that work by preparing bulk supplier orders and suggesting discounted existing menu dishes. The manager remains in control of purchases and promotions.

### 1.2 Classroom MVP versus future commercial product

The classroom demonstration uses one fictional restaurant, seeded historical data, a simulated POS and simulated supplier. The React interface and backend are functional: login, stock deductions, forecasts, orders, shipment receipt and discounted POS prices operate on persistent SQLite records. The simulation does not contact an actual restaurant, supplier, payment processor or AI provider. Future integrations can replace the simulated adapters without changing core inventory rules. Activity 2 explicitly allows preset orders for the demo and omits live delivery location; the MVP Requirements document describes the eventual external synchronization goal. The instructor's acceptance of simulation has not been independently verified.

The product will initially use deterministic JavaScript algorithms instead of a trained AI model or generative AI. In the demo, describe the results as historical forecasts and rule-based recommendations. Actual AI integration can be added later. Inventory is an estimate of physical stock, not a sensor reading or guarantee of freshness or stock availability.

### 1.3 Commercial context (not additional engineering scope)

The team positions AYT as an affordable, easier-to-use alternative to paper/spreadsheet processes and more complex inventory platforms. Activity 2 proposes direct local restaurant outreach, demonstrations, a one-month free pilot (AllYawLite), feedback and referrals. AllYawLite represents HighYaw trial access in the commercial business model; trial expiration, real billing and customer acquisition features are not implemented in this MVP. Potential pilot measures include employee time saved, inventory tracking accuracy, waste reduction, usefulness of forecasts and willingness to pay. The seeded demonstration cannot establish actual measured savings or real customer adoption. Investor projections, fundraising, legal formation, patent tasks, reading notes and personal team information are not application requirements.

### 1.4 Core workflow in one example

A manager logs in, sees chicken stock of 6 kg, a low-stock threshold of 5 kg and a target of 15 kg. A chicken sandwich recipe uses 200 g per serving. An employee submits ten sandwiches in the simulated POS. The backend deducts 2 kg, records the sale-related consumption, leaves 4 kg, and displays a low-stock alert. With no incoming shipment, the suggested replenishment is 11 kg. In LowYaw the manager orders externally (simulated by the presenter) and records supplier, ingredients, actual ordered quantities and expected arrival. In HighYaw AYT automatically prepares a bulk request, and the manager reviews and approves simulated submission. In either plan the stock stays at 4 kg until the manager confirms physical receipt. If only 10 kg arrives, 10 kg is added, yielding 14 kg, and the shortage is recorded. A separate lettuce example uses 10 kg, two days until cutoff and 2 kg/day historical demand, yielding 6 kg predicted waste; HighYaw recommends an existing salad and lets the manager activate a 10% discount in the simulated POS.

### 1.5 Vocabulary used throughout

| Term | Meaning |
|---|---|
| POS / customer order | Restaurant sales interface / a diner ordering dishes; consumes ingredients. |
| Supplier order / purchase order | Restaurant purchasing ingredients from a supplier; does not increase stock until receipt. |
| Ingredient / inventory item | A catalog record with unit, thresholds and supplier. |
| Batch | A particular received quantity of an ingredient with its own expiration cutoff. |
| Physical stock | All recorded remaining batches, including expired quantities awaiting disposal. |
| Usable stock | Remaining stock excluding batches at or past their cutoff. |
| Threshold / target | Low-stock trigger and desired replenished quantity, respectively. |
| FEFO | First-expiring usable stock is consumed first. |
| Forecast | Estimated future stock from historical sales usage, expiration and scheduled deliveries. |
| Predicted waste | Estimated usable stock that will remain at its cutoff under normal demand; not actual discarded food. |
| Restock recommendation | Calculated suggested quantities displayed in both plans; not an order. |
| Automatic purchase request | HighYaw-only saved draft awaiting manager review and approval. |
| Manual order record | Manager-entered record of an externally placed order; an incoming shipment, not an automatic supplier submission. |
| Daily special | HighYaw recommendation of an existing dish; a manager may activate a 10% POS discount. |

### 1.6 Required scope and exclusions
| ID | Requirement | Scope |
|---|---|---|
| F01 | Login and role separation | Manager (admin) and employee (normal user), predefined accounts |
| F02 | Front page | Dashboard with top alert banners and collapsible left navigation |
| F03 | Inventory | Add, view, edit, remove/archive; search/filter and optional grid columns |
| F04 | Inventory batches | Multiple batches; known dates or conservative estimated ranges with ingredient defaults |
| F05 | Measurement units | Mass, volume and count; nullable expiration for nonperishables |
| F06 | Menu and recipes | Managers configure dishes and ingredient quantities per serving |
| F07 | Simulated POS | Submit dish orders and automatically deduct stock in both plans |
| F08 | Usage history | Distinguish sales consumption, receipts, waste and adjustments |
| F09 | Forecasting | 1, 2, 3, 7, 15, 30 days; seven-day history, expiration and incoming deliveries |
| F10 | Alerts | Low stock, expiring items and action-required notices in the app |
| F11 | HighYaw restocking | Automatically prepare bulk requests for low-stock ingredients; manager approves sending |
| F12 | LowYaw restocking | Manager sees calculated quantities, orders externally, records order details; no automatic purchase requests |
| F13 | Manual purchase orders | Record externally placed orders for existing/new ingredients in both plans |
| F14 | Deliveries | Simulated submission, current/history, explicit manager confirmation of receipt |
| F15 | Daily specials | HighYaw only; historical waste prediction, existing dishes, manager-activated 10% POS discount |
| F16 | Demo environments | Environment-configured initial plan and manager demo switch; one shared seeded SQLite database |
| F17 | Reset | Manager-only explicit reset of seeded demo data |
| F18 | Settings | Restaurant/shipping information, supplier and reorder settings |

**Excluded:** Real POS APIs/webhooks and supplier API/email submission; actual purchases, payments, billing, subscription expiration; live shipment GPS; customer PII or payment card data; generative AI, model training and external AI credentials; ingredient cost accounting, invoicing or profit analytics; multi-restaurant onboarding; public registration, password recovery, employee administration; production deployment and advanced mobile applications. A simulated POS and supplier are explicitly identified as simulations. Actual third-party sync is part of the commercial goal but not demonstrated as a live integration (S4 p. 1 vs S2 §6 preset demo orders). Instructor acceptance of this interpretation is not independently verified.

## 2. Subscription plans and shared restaurant data

The plan determines which automation features are available, not whether the account belongs to a manager or employee. Both account roles exist in both plans. The team’s Activity 2 pricing description explicitly says LowYaw users decide when and what to reorder and HighYaw adds automated reordering and daily recommendations. Basic forecasting and predicted waste in both tiers are agreed implementation choices; they are not explicitly allocated by the original pricing description.

| Capability | LowYaw | HighYaw |
|---|---|---|
| Inventory, recipes, batches, POS deductions and history | Yes | Yes |
| Expiration alerts and seven-day forecasts | Yes | Yes |
| Predicted waste estimates | Yes | Yes |
| Low-stock alerts and calculated restock quantities | Yes | Yes |
| Prepopulate manual order recording form | Yes | Yes |
| Record externally placed supplier orders | Yes | Yes |
| Automatically prepare bulk purchase requests | No | Yes |
| Approve and submit to simulated supplier | No | Yes (automatic draft workflow) |
| Track incoming shipments and confirm receipt | Yes | Yes |
| Recommend and activate 10% daily specials | No | Yes |

**LowYaw:** provide actionable information, including exact suggested quantities. The manager performs purchasing outside AYT and records the actual order. **HighYaw:** automatically prepare a consolidated draft for the manager; one explicit approval submits the simulated order. The same manual recording workflow remains available. In both plans receipt is a separate explicit action. No real orders are transmitted by either plan.

The manager can switch plans in demo Settings, or the team can launch an explicit environment profile. Both use the same SQLite file and restaurant. No new login, registration, payment or database migration is required to switch. inventory, recipes, users, history, manual drafts, approved purchases and deliveries remain intact. Switching to LowYaw suspends automatic drafts (retains records, hides pending approval and forbids approval/edit/regeneration); deactivates all active specials; disables auto restocking. Switching to HighYaw re-evaluates eligible stock and reconciles suspended drafts without duplicate orders; preserve manager edits and flag stale lines for review. Previously deactivated specials do not reactivate automatically. Existing submitted orders remain receivable in either plan. AllYawLite may be represented as HighYaw capabilities in future; no trial timer or real billing is implemented.

The backend, not the frontend, enforces plan restrictions. A user cannot bypass them by calling an endpoint directly. Configuration precedence and local launch instructions are in Section 10.

## 3. Accounts, login and permissions

**Confirmed:** One restaurant, two predefined account types. Manager is the admin role; employee is the normal role. Only managers approve purchases and confirm deliveries. No user registration.

| Action | Manager / admin | Employee / user |
|---|---|---|
| View dashboard, inventory and batches | Yes | Yes |
| View menu and recipes | Yes | Yes |
| Submit customer POS order | Yes | Yes |
| View forecasts (both plans) | Yes | Yes |
| View deliveries and order requests | Yes | Yes, read-only |
| View HighYaw specials | Yes | Yes, read-only |
| Activate/deactivate specials | Yes | No |
| Switch demo plan | Yes | No |
| Add/edit/archive inventory, adjust stock or log waste | Yes | No |
| Add/edit/archive recipes | Yes | No |
| Configure units, suppliers and thresholds | Yes | No |
| Record external orders; create/edit/cancel drafts | Yes | No |
| Approve/send automatic HighYaw supplier orders | Yes | No |
| Confirm shipment receipt | Yes | No |
| Restaurant settings and demo reset | Yes | No |

### 3.1 Default demo credentials and authentication lifecycle

| Account | Username | Password (local demo only) | Stored role |
|---|---|---|---|
| Manager | `manager` | `manager123` | `admin` |
| Employee | `employee` | `employee123` | `user` |

The database seeds these two accounts with hashed passwords; local environment settings can override the initial demo credentials. No plaintext password is stored in SQLite or exposed to the frontend. The README provides the default demo login instructions; these are deliberately non-production credentials. Login, credential validation, session persistence, logout, protected pages and backend authorization are fully functional. Registration, password recovery, email verification and creation of additional employees are explicitly excluded. An invalid login displays a clear error; unauthorized API calls return 401 or 403 as appropriate. A manager or employee can log in independently to the same restaurant. Session cookies or equivalent protected server-side sessions must be used; session expiry and logout invalidate access. An employee can report a discrepancy verbally to a manager; no separate reporting workflow (D08). No role change UI or shared login. Use separate browser profiles/private windows to demonstrate both roles simultaneously. Backend checks permissions for every mutation.

## 4. Inventory, units, batches and expiration

S4 pp. 2–3 requires item name, nearest expiration date and current quantity in the gridsheet. These columns cannot be hidden. Optional columns include category, unit, start-of-day quantity, last 24-hour rate of change, average daily consumption, usable stock, threshold, target and status. Provide filters for names, expiration before a selected date, quantities above/below a selected value, low stock and expired/expiring. The inventory list is not directly editable; manager uses an Edit button and explicit Save. Add items with name, unit, quantity and known expiration or estimated range if perishable, plus sensible thresholds/targets. An initial zero-quantity item may be created for future delivery; it has no active batch yet.

### 4.1 Units and quantities

Confirmed units include grams, kilograms, milliliters, liters and individual pieces. Proposed base units: grams, milliliters, and each. Convert kg to g and L to mL before storing or calculating; never convert mass to volume without a density model (out of scope). Piece stock must use whole units; measured quantities may be fractional within a documented precision. Once stock/recipe history exists, restrict changing the base unit to avoid corrupting history. Display the chosen unit consistently in inventory, recipes, forecasts, and supplier orders.

### 4.2 FEFO and expiration

Track the amount and expiration of each batch. Example: chicken batch A 5 kg expires in 1 day, batch B 3 kg expires in 4 days. Total stock 8 kg. A 6 kg consumption event deducts 5 kg from A and 1 kg from B, leaving 2 kg in B. Consume first-expiring usable stock first (FEFO); break ties by receipt time/ID; no-expiry stock comes last. Never consume expired stock. Restaurant practice may differ; allow a manager to correct the modeled quantities and log waste.

Confirmed expiration planning (D05, D13): managers select one of three methods for each new batch:

| Method | Inputs | Effective planning date |
|---|---|---|
| Known date | Supplier-provided date | That date |
| Estimated range | Earliest and latest estimated dates | Earliest date |
| No expiry | Nonperishable item only | None |

Managers can configure optional minimum/maximum shelf-life days per ingredient. At receipt, derive estimated dates from the actual receipt date and those defaults, prefill the form, and require the manager to verify or override them. Do not provide universal food shelf-life defaults as safety advice. Seed values are fictional demo assumptions. Validate date order, required fields and nonnegative shelf-life durations; warn on already-expired receipts and retain them as unusable if confirmed. Store both range endpoints and the effective cutoff, plus the source/method. A change to an ingredient default affects future batches only. A known supplier cutoff must not be extended by a longer default estimate.

**Conservative cutoff convention:** treat the effective date as the first unavailable local calendar date (exclude stock from the start of that date). This explicit conservative engineering choice avoids planning usage on the earliest possible expiration day; it is not a food-safety guarantee. Display the cutoff and whether it is estimated. Near-expiration usable stock has a cutoff within the next two calendar days. Keep expired batches in physical stock until a manager records disposal, but exclude them immediately from usable stock, recipe deductions, specials and replenishment availability. Display physical, usable and expired quantities separately. No automatic physical disposal is assumed. Managers can correct actual stock or an erroneous date with a reason. Unexpected damage, storage problems and early spoilage remain possible, so this system cannot replace real inspection or food safety practices.

### 4.3 Inventory edits and history

Manager can edit catalog details, add batches, record actual batch quantity corrections or discard stock with a reason. Current aggregate quantity is derived from batches; adjusting it must update the appropriate batches and ledger. Nearest expiration is derived, not separately overwritten. Start-of-day quantity is a derived snapshot from history. Last-known 24-hour consumption and net rate of change are calculated separately, because receipts and waste are not customer demand. Do not delete historical movement records or use expired quantities to satisfy low-stock thresholds.

## 5. Recipes, simulated POS and automatic ingredient deductions

A restaurant iPad or kiosk normally runs third-party POS software. A commercial AYT integration would receive structured order events through an authorized POS API/webhook, not read the tablet itself. The approved classroom substitute is a simulated POS page in the same application, usable in a separate tab. It sends the same kind of order payload to the backend and runs real recipe deductions; it is not merely a static demonstration.

Manager defines dishes and the amount of each ingredient required per serving. Example: cheeseburger uses one bun, 150 g beef, one cheese slice, 30 g lettuce. The employee submits four burgers; the backend validates the dish and quantity, aggregates required ingredient amounts across every order line, checks usable stock inside a transaction, consumes batches in FEFO order and logs movements. If any required ingredient is insufficient, reject the entire order with a meaningful error and no partial deduction or negative stock (D06). Unique order event IDs make retrying the same order safe. Persist the order and ingredient movement history. Store the server-calculated menu price and any active 10% special discount with each order line. Use integer cents and round each discounted unit price to nearest cent. Revalidate the active special and stock at submission; never trust prices from the browser. Display order totals for the demo only. No payment, customer names, tableside transactions, tax calculations or actual external POS synchronization.

After successful consumption, recompute alerts and the HighYaw restock draft. The next dashboard poll shows the changed stock and purchase request. A future provider adapter can normalize genuine POS events into this same service.

## 6. Historical forecasting and predicted waste

This is Brandon's original module (S4 p. 2). Required durations: **1, 2, 3, 7, 15, 30 days**. User approved seven days of history and including expected deliveries and expiration. The method is deterministic and explainable, not trained AI.

### 6.1 Inputs and usage rate

Calculate average daily customer consumption over the trailing seven completed local calendar days, excluding today to avoid partial-day bias. Divide total sale-related consumption by observed days, including known zero-sale days. Track when an item began collecting data; with fewer than seven known days show the smaller sample size and reduced confidence; with no history display insufficient data instead of assuming zero demand. Show last 24-hour usage separately, as well as the start-of-day quantity and net stock changes if requested. Receipts, spoilage, stock corrections and cancellations do not artificially increase measured demand.

Example: seven daily consumption quantities of 1.5, 2, 1, 2, 2.5, 3 and 2 kg total 14 kg, so average usage = 2 kg/day. With 10 kg usable stock and no expiry/delivery, 1 day predicts 8 kg, 2 days predicts 6 kg, 3 days predicts 4 kg, and 7 days predicts 0 kg plus 4 kg unmet demand. Do not display negative predicted stock. Actual future usage may vary.

### 6.2 Expiration- and receipt-aware simulation

Copy current usable batches into an in-memory forecast without modifying SQLite. Simulate from the current restaurant-local date through day 30. For each forecast day, remove batches that reach their conservative cutoff, add scheduled approved deliveries, then consume expected daily demand using FEFO. For simplicity use calendar-day buckets and a documented daily-demand assumption; do not pretend to predict precise intraday usage. Define horizon N as N daily demand steps; report stock at the end of those steps and exclude stock reaching cutoff at the horizon boundary. Use the same cutoff convention throughout forecasts, inventory and specials. Accumulate unmet demand and predicted waste per batch. Return all six requested horizons and the first estimated stockout day. With 10 kg, 2 kg/day and no receipts or expiration, day 7 returns 0 kg and 4 kg cumulative unmet demand.

Forecast incoming quantities only from approved, outstanding deliveries scheduled within the horizon. Flag overdue arrivals rather than assuming they have arrived. Where ingredient shelf-life defaults exist, estimate incoming batch cutoff from expected receipt date plus minimum shelf-life; label it provisional. Without defaults, show unknown expiration and flag uncertainty; do not count unknown-expiration incoming perishable stock as confirmed usable for a special. Show a no-delivery baseline and an expected-delivery projection so the manager can distinguish current stock from uncertain future replenishment. A forecast never creates inventory or a shipment receipt.

### 6.3 Predicted food waste (confirmed core differentiator, D14)

Predict the amount of each currently usable batch that will remain at its effective cutoff under normal consumption. Use the seven-day average and FEFO allocation across all earlier batches; avoid independently subtracting the same demand from multiple batches. Accumulate remaining quantity when each batch reaches cutoff. For a single 10 kg lettuce batch, 2 kg/day demand and two full demand days before cutoff, predicted at-risk waste is 6 kg. For multiple batches, simulate consumption in order and report each batch separately. If history is missing, show a clearly labeled unknown risk estimate and simple near-expiry alert; do not invent demand. A known zero-usage history is different and predicts that all remaining stock is at risk.

Return risk quantity, unit, cutoff, known/estimated method, days remaining, history coverage and forecast assumptions. Show estimated waste in the inventory and forecast views for both plans; only HighYaw can generate or activate dish specials from these estimates. Expired stock is reported separately from future predicted waste. Estimates update after sales, receipts, corrections and date changes, but never automatically discard stock. No claims of actual waste savings unless actual disposal and comparable baseline data have been measured.

Forecast response: ingredient identity, current physical/usable/expired stock, unit, observed days, last24HourUsage, averageDailyUsage, six horizons, unmet demand, predicted waste by batch, included receipts and caveats. Seven-day average is an explainable baseline; seasonality, sensor monitoring, external AI and training are excluded.

## 7. Alerts, restocking and purchasing

### 7.1 Alert banners (both plans)

At the top of the application, display a concise attention summary for low usable stock, near expiry/expired stock, forecasted shortages, and manager actions (pending approvals and delivery receipts). Link to the relevant page. Alerts should reflect current records and disappear when resolved; do not accumulate duplicate notifications. No email/SMS. Employees may see operational alerts but cannot authorize purchases or receipts.

### 7.2 Shared restock calculation and HighYaw trigger

Each ingredient has manager-configured low-stock threshold, target stock and preferred supplier. Confirmed trigger: usable stock at or below threshold. Use a supplier's expected lead time (default two days) to warn about projected shortages; forecast warnings do not generate early automatic purchase requests before threshold crossing. For an eligible item, suggested quantity = max(0, target stock - usable stock - relevant outstanding approved quantities). Do not subtract an unapproved draft from its own recommendation. Account for expiry and upcoming delivery dates when estimating availability; do not present incoming stock as already received. If a future delivery may arrive too late, warn the manager. Round count-based quantities appropriately.

Automatically consolidate eligible ingredients for the same supplier into one pending purchase request. With one seeded preferred supplier, the demo shows one bulk order. Use distinct drafts only when suppliers differ. Re-evaluate after stock/receipt/settings changes and on startup, plus a simple periodic check while the application runs for time-driven expirations (D03). Avoid duplicate pending auto drafts or repeat orders for already covered needs. Manager edits, additions and removals should not be overwritten by automatic refresh; proposed policy is to preserve edited drafts and show stale suggestions/refresh action. A cancelled request should not instantly recreate itself on every poll; suppress it until relevant inventory changes or the manager explicitly regenerates it (D03).

HighYaw does **not** spend money automatically. The manager sees all eligible ingredients grouped by supplier, current usable stock, suggested/requested amount, outstanding deliveries and supplier. The manager can change, add or remove lines. Approval sends the final reviewed order to the simulator only. In LowYaw the same calculation produces informational recommendations but never creates a pending automatic draft. HighYaw also supports manual recording of external orders. No real AI or supplier purchase is performed.

### 7.3 LowYaw workflow: recommendations and manual order recording

The Restock Recommendations view displays each low-stock ingredient, usable quantity, threshold, target, relevant incoming quantity, preferred supplier and recommended quantity. Both tiers can see the calculation; LowYaw has no bulk auto-draft or Approve & Send action. A manager can choose **Record Manual Order** from a recommendation (prefilled but editable) or start a blank form for an out-of-schedule item. Managers can add multiple existing ingredients or define a new zero-stock ingredient; specifying multiple ingredients manually is not automatic bulk purchasing.

After placing an order outside the app (in the demo, the presenter simulates this), the manager records supplier, ingredient names/IDs, actual ordered quantities and units, expected arrival date and time, and optional external reference/notes. A manager can enter a different quantity from the suggestion and add/remove lines. Clicking **Save Manual Order / Mark Ordered** records an externally placed purchase and creates an incoming delivery. It does not send any request to a supplier or increase physical inventory. This workflow is also available in HighYaw for discretionary purchases.

Example: after ten sandwiches leave 4 kg of chicken against a 5 kg threshold and 15 kg target, the recommendation is 11 kg, assuming no outstanding orders. The manager may order only 8 kg and enter that amount. The database then shows 4 kg current stock and 8 kg expected incoming; the forecast includes the incoming shipment at its estimated arrival. The manager later records actual received quantities, which are the only quantities credited to stock.

### 7.4 HighYaw workflow: automatic approval

The same threshold crossing automatically produces or updates an editable saved purchase request in Order Requests and an action-required banner. For each supplier, group all eligible ingredients into a single bulk draft. The manager reviews the complete ingredient list, suggested quantities, supplier, shipping information and expected arrival, changes any necessary values and selects **Approve & Send Order (Demo)**. The backend atomically records the approval, simulated supplier submission reference and incoming delivery; it must not credit inventory. The employee may see operational alerts and delivery details, but cannot edit or approve the request. Forecast warnings alone never create drafts before the threshold is reached. The periodic check only reconciles eligible records and does not repeatedly generate duplicate drafts.


### 7.5 Delivery receipt and purchase lifecycle (both plans)

Proposed states: draft/pending approval -> submitted (simulated) -> incoming delivery -> received; cancelled for unsubmitted drafts; suspended for automatic drafts while LowYaw is active. Optional separate shipped/in-transit label is simulated and must not imply live tracking. A submitted request is not freely editable; corrections are separate manager actions. Purchase and delivery records retain dates, who approved and who received, supplier, reference and quantities.

1. **Prepare:** HighYaw creates the bulk draft; for a manually placed external order in either tier, a manager enters or prefills an editable order record. Existing ingredients or newly defined zero-stock ingredients may be added. No stock increases.
2. **Review:** Manager reviews full list, quantities and supplier/shipping information, adjusts or removes lines, and sees a confirmation summary.
3. **Record or send:** Manual path: manager confirms an externally placed order with actual ordered quantities, supplier and expected arrival date/time; creates incoming delivery without any submission. HighYaw automatic path: explicit Approve & Send Order (Demo), validating role, plan, draft state and quantities, creates simulated supplier reference and expected delivery. Both paths retain their origin and status; neither increases stock or sends a real external request. Duplicate confirmations return the existing result or reject cleanly.
4. **Delivery receipt:** manager opens incoming delivery, verifies actual received amounts and known expiration dates or estimated ranges for the received batches, then clicks Confirm Delivery Received. A manager can split a line into multiple batches if expirations differ. SQLite creates batches, stock movements and receipt history atomically. Received amounts, rather than originally requested quantities, are credited. Duplicate receipt attempts do not credit stock again.
5. **After receipt:** delivery moves to history; forecasts/alerts and pending auto recommendations refresh. Inventory grid immediately shows new stock.

Confirmed D04: one final receipt per shipment, with actual quantities and a note for any discrepancy; ongoing partial deliveries/backorders are not implemented initially. Unreceived quantities in a final receipt are not counted as outstanding afterwards. Support true partial receipts only if required. Seed a fictional supplier and shipping address; never use a real recipient or real payment data. Activity 2 describes preset order placements and no live shipment location; this workflow is a functional simulation of those concepts.

## 8. Daily specials (HighYaw only)

Confirmed D07, D14 and D15: rule-based recommendations prioritize ingredients predicted to go unused before expiration, and a manager can activate a 10% discount on an existing dish. The simulated POS must show and actually apply that discount. LowYaw cannot generate or activate specials. Real AI and publishing to external POS are future extensions.

### 8.1 Recommendation algorithm

1. Identify usable batches with a cutoff within two days and positive predicted waste (Section 6.3). Never recommend consuming expired stock. If history is insufficient, label risk unknown rather than invent a numerical estimate; optionally show a separate near-expiry advisory, not a ranked waste prediction.
2. Match at-risk ingredients to existing active menu recipes; do not invent dishes. Verify every recipe ingredient has sufficient usable quantity for at least one serving.
3. Calculate feasible servings as the minimum of available ingredient quantity divided by recipe quantity across all recipe ingredients, rounded down. For each risk ingredient estimate the amount of at-risk stock a promotion could help use, bounded by available stock and recipe requirements. Use FEFO allocation to ensure the identified batches would actually be consumed. Rank dishes by urgency and normalized coverage of at-risk stock, not by adding grams, milliliters and pieces. Clearly label potential benefits as estimates; discount uplift is not known and must not be assumed to guarantee additional sales.
4. Display dish name, risk ingredients, cutoff dates, projected unused amounts, feasible servings, base price and 10% discounted price. Show an empty state if no eligible recommendation exists.

### 8.2 Activation and lifecycle

Manager clicks Activate Daily Special after reviewing the recommendation. Backend verifies HighYaw, role, current eligibility and price, records activation date and risk-batch references, and exposes the effective price to the simulated POS. Employee may view and sell the discounted dish but cannot activate/deactivate it. One active special per dish; discounts do not stack. Use integer cents (e.g. $12.00 -> $10.80); order totals and historical prices remain stable after deactivation. No ingredient costing, payment processing or margin analysis.

Automatically deactivate when the restaurant-local business day ends (midnight for demo), referenced at-risk stock is exhausted or reaches its cutoff, any required ingredient becomes unavailable, the dish is archived, or plan changes to LowYaw. Re-evaluate after mutations and periodically, and always validate at POS read/submission so a stale browser cannot apply an expired discount. Manager can deactivate at any time. Do not automatically reactivate a special on stock receipt or upgrade. If several risk batches support a special, keep it only while at least one remains usable and relevant; if a cutoff is reached on any associated batch, recompute eligibility before continuing. No automatic marketing messages or real menu price changes outside the simulator.

### 8.3 Demo example

Seed a lettuce batch of 10 kg with two full consumption days before its cutoff and seven-day history averaging 2 kg/day. Display 6 kg predicted waste, recommend a salad using lettuce, activate the 10% discount, switch to employee POS, submit a discounted salad order and show the stock and risk forecast updating. Verify normal price returns on deactivation or switching to LowYaw. The seeded restaurant and quantities are fictional; this is not food safety advice or a measured business outcome.

## 9. Visual design and complete frontend page guide

Design direction confirmed: modern, clean and inspired by the supplied skincare website collage, without copying its ecommerce structure. Use a pale mint/sage accent, off-white or white surfaces, forest-green primary actions, clear sans-serif typography, rounded cards, restrained borders, ample whitespace, and meaningful status colors. Preserve the team's name and tagline. Use readable contrast; do not communicate stock status by color alone. Desktop/laptop first, with usable tablet layouts and no unnecessary animations or external imagery dependency.

Suggested palette: background `#F8FAF6`, mint `#DDF2E7`, sage `#A7D5BD`, primary `#285A46`, text `#202B25`. Exact palette/layout is a proposed visual default, not an additional requirement. Use a persistent left sidebar that can collapse; header shows restaurant, active plan, current account, and logout. Top banner uses live counts and links, with separate feedback for successful actions and errors. Keep dense inventory tables practical rather than filling them with decorative cards.

| Screen | Required contents / interactions |
|---|---|
| Login | Username, password, clear invalid-credentials message, sign-in button; predefined demo accounts (Section 3), no registration |
| Dashboard | Total items; low-stock, expiring/expired, pending approvals and incoming deliveries counts; attention list; HighYaw special preview; recent activity |
| Inventory | Read-only main grid, search/filter, optional columns, manager add/edit/archive, batch detail and movement history |
| Menu & Recipes | Existing dishes and recipe quantities; manager creates/edits/archives dishes; employee read-only |
| Simulated POS | Existing dishes, quantities, active special badges and discounted prices, order review and submit; clear simulated label and deduction result; no payment |
| Forecasts | Ingredient selector, current usable stock, last 24h consumption, average daily usage, six predictions, forecast chart and assumptions |
| Order Requests | HighYaw generated draft, editable lines for manager, summary, approve/send or cancel; both tiers show calculated restock recommendations and appropriate order history |
| Manual Order | Supplier, selected ingredients, actual ordered quantities, expected arrival date/time, optional reference/notes; prefilled recommendations or blank form; manager records external order (no submission) |
| Deliveries | Current and completed tabs, supplier, reference, status, expected date, lines and receipt action |
| Daily Specials | HighYaw only; ranked existing dishes, predicted waste by batch, original and discounted price, manager activate/deactivate controls, active state |
| Settings | Restaurant name/address, supplier and shelf-life defaults, demo plan switch; role-restricted reset with destructive-action confirmation |

Every screen must provide loading, empty and error states, clear validation, and prevent accidental duplicate actions. Basic accessibility: labels on forms, keyboard navigation, visible focus, readable text, responsive tables. Poll relevant visible pages approximately every five seconds so a POS order in another browser tab appears without a manual refresh; avoid WebSockets unless later needed. Protect unsaved form edits from polling overwrites.

## 10. Technology, architecture and development configuration

**Confirmed:** React frontend, Node.js with Express backend, plain JavaScript, SQLite, local demo. React is the sole frontend framework; Angular, Python and C++ are not needed. The existing repository will receive the approved project later; do not push or alter it during review.

**Proposed:** Vite for React, ES modules, standard CSS, React routing, REST/JSON, one Node process and one shared SQLite database. Use a small SQLite adapter and parameterized SQL rather than an ORM. Choose a supported Node LTS version and compatible dependency versions when implementation is authorized; record prerequisites in the README. Use a same-origin API proxy in development. No dependency on cloud services or paid APIs at runtime.

### 10.1 Environment profiles and launch

Use one codebase, one restaurant, and one persistent SQLite file (`data/allyawtracking.sqlite`). Both plan profiles point to the same absolute resolved database path. Provide `.env.example`, local `.env` and optional plan profile examples. `SUBSCRIPTION_PLAN=HighYaw` or `LowYaw` selects the initial active plan on explicit profile startup. A normal restart without an explicit plan override preserves the stored plan. `DEMO_MODE=true` enables manager-only plan switching from Settings; the database stores the effective plan and the backend reads it for every gated action. An explicit environment profile override changes that same persisted setting using the same transition rules. The frontend obtains plan capabilities from the backend, never from an untrusted browser flag.

| Setting | LowYaw profile | HighYaw profile |
|---|---|---|
| SUBSCRIPTION_PLAN | LowYaw | HighYaw |
| DATABASE_PATH | data/allyawtracking.sqlite | data/allyawtracking.sqlite |
| DEMO_MODE | true | true |
| PORT | 3000 | 3000 |

Root commands: `npm install`, `npm run dev`, `npm run dev:lowyaw`, `npm run dev:highyaw`. The root dev command starts Vite (5173) and Express (3000) together. Run only one backend against the shared database during the demo; switch plans in Settings rather than running competing profiles. Document the supported Node LTS and dependency prerequisites at implementation time. Actual dependency installation and local browser testing are not part of this specification turn.

Environment files configure initial demo credentials (see Section 3), but individual roles are stored in SQLite. Example defaults: `DEMO_MANAGER_USERNAME=manager`, `DEMO_MANAGER_PASSWORD=manager123`, `DEMO_EMPLOYEE_USERNAME=employee`, `DEMO_EMPLOYEE_PASSWORD=employee123`. These are local demo credentials only. Actual local env files and SQLite files are excluded from Git; commit safe examples. Environment/profile selection sets the persisted plan only on explicit override; a standard restart preserves it. The transition rules are explained in Section 2. The development URLs are `http://localhost:5173`, `http://localhost:3000`, and `http://localhost:5173/pos`.

## 11. Database model and invariants

One restaurant in the shared database, relational foreign keys, IDs and timestamps. Store quantities in consistent base units. Every quantity-changing operation records movements. Use transactions for multi-step operations and preserve history even if items are archived. The following is a logical schema, not executable SQL; exact constraints and names will be approved through implementation review.

| Table | Principal fields and responsibilities |
|---|---|
| restaurants | restaurantId, name, shippingAddress, timezone, subscriptionPlan, createdAt |
| users | userId, restaurantId, username, passwordHash, role, isActive |
| sessions | sessionId/tokenHash, userId, expiresAt; authentication persistence |
| suppliers | supplierId, restaurantId, supplierName, leadTimeDays, isActive |
| inventoryItems | inventoryItemId, restaurantId, itemName, category, historyStartDate, baseUnit, displayUnit, isPerishable, lowStockThreshold, targetStockQuantity, supplierId, defaultShelfLifeMinDays, defaultShelfLifeMaxDays, isArchived |
| inventoryBatches | batchId, inventoryItemId, receivedQuantity, remainingQuantity, expirationMethod (known/range/none), knownExpirationDate, earliestEstimatedExpirationDate, latestEstimatedExpirationDate, effectiveExpirationDate, receivedAt, deliveryItemId (optional) |
| inventoryMovements | movementId, inventoryItemId, batchId, movementType, quantityChange, occurredAt, actorUserId, relatedOrderId or deliveryId, reason |
| dailyInventorySnapshots | optional derived/cache table: inventoryItemId, localDate, openingQuantity; may instead compute from ledger |
| menuItems | menuItemId, restaurantId, dishName, description, basePriceCents, isArchived |
| recipeIngredients | menuItemId, inventoryItemId, quantityPerServing in base unit; one row per ingredient |
| customerOrders | customerOrderId, externalOrderId unique, restaurantId, source, submittedAt, submittedBy |
| customerOrderItems | customerOrderItemId, customerOrderId, menuItemId, servingQuantity, originalUnitPriceCents, appliedUnitPriceCents, discountPercent, specialId (optional); retain recorded historical recipe usage in movements |
| purchaseOrders | purchaseOrderId, restaurantId, supplierId, orderType (automatic/manual), origin (simulatedSupplier/externalManual), status, createdAt, approvedAt, approvedBy, submittedAt, expectedDeliveryAt, simulatedReference or externalReference, notes |
| purchaseOrderItems | purchaseOrderItemId, purchaseOrderId, inventoryItemId, requestedQuantity; preserve approved quantities |
| dailySpecials | specialId, menuItemId, discountPercent, status, activatedAt, activatedBy, businessDate, deactivatedAt, deactivationReason; linked risk batches (separate relation or normalized records) |
| deliveries | deliveryId, purchaseOrderId, status, expectedArrivalAt, receivedAt, receivedBy, simulatedTrackingReference |
| deliveryItems | deliveryItemId, deliveryId, purchaseOrderItemId, expectedQuantity, receivedQuantity, discrepancyNote; one or more receipt batches provide expiration dates |

Important invariants: positive order and recipe amounts; nonnegative remaining batch stock; unique dish/ingredient names within the demo restaurant (case-insensitive proposed); no incompatible unit conversions; target stock >= threshold; archived inventory cannot be used for new recipes/orders, and cannot be archived if active recipes or unresolved orders reference it. Historical records never disappear on archiving. Derived quantities, rates and earliest expiration dates come from the batch/ledger records rather than inconsistent separately editable totals. Dates are stored as date-only expiration values and explicit timestamped events. Use one documented restaurant timezone (proposed America/Los_Angeles) for daily reporting, not hard-coded dates.

## 12. REST API contract

All paths under `/api`; use JSON and consistent error responses. Authenticated read endpoints return only the current restaurant's records. Mutations verify role and plan server-side. Exact routes are not yet approved application code.

| Endpoint family | Operations |
|---|---|
| auth | Login, logout, current session, plan/permissions |
| dashboard | Metrics, current alert counts, recent activity |
| inventory | List/filter, item details, add/edit/archive, batches, adjustment and waste |
| menu | List/details, create/update/archive dishes and recipe lines |
| customer-orders | Submit simulated POS event; list order history |
| forecasts | Return six horizons and usage history per ingredient |
| restock-recommendations | Read calculated low-stock quantities in both plans; never create orders in LowYaw |
| purchase-orders | List, record externally placed manual order (supplier, items, quantities, arrival timestamp, optional reference/notes), retrieve/edit/cancel unsubmitted draft, HighYaw automatic approve-and-send, optional regenerate |
| deliveries | Current/history/details; manager receipt confirmation |
| specials | Return HighYaw rule-based recommendations, active specials; manager activate/deactivate |
| settings | Restaurant/supplier info; manager settings update, demo plan switch; protected demo reset |

Error handling: 400 validation failure, 401 no session, 403 role/plan forbidden, 404 not found, 409 conflict (insufficient stock, duplicate or incompatible state), 500 unexpected failure with non-sensitive message. No browser may directly write SQLite. Maintain transactions, parameterized queries, input validation, unique external order IDs, and guarded status transitions. Store password hashes and use a server-side session with HttpOnly cookie or similarly protected local authentication design. Keep credentials out of the frontend and repository. Restrict local server exposure by default; if demonstrating on a second device, use a trusted local network and explicit binding. Production HTTPS and other hardening are not part of this classroom delivery.

## 13. Source organization and readable code standards

Proposed repository layout: `frontend/src/components`, `frontend/src/pages`, `frontend/src/services`, `frontend/src/styles`; `backend/src/routes`, `backend/src/controllers`, `backend/src/services`, `backend/src/database`, `backend/src/middleware`, `backend/src/integrations`, `backend/src/utilities`; `backend/tests`; README, specification, example env configurations, .gitignore and editor formatting settings. Small service modules by responsibility, no unnecessary layers or microservices. Keep team modules identifiable: Brandon prediction; Andrew inventory database; Adam usage trigger; Jacob user database; Kevin dashboard. Other responsibilities not explicitly assigned in S4 are left unassigned.

**Mandatory coding standard confirmed by user:** literal tab characters for indentation (one tab per block after opening brace, four-space visual width), opening brace on same line, aligned closing braces; no mixed indentation. Descriptive camelCase for variables, parameters, functions and object properties. Use PascalCase React components, uppercase conventional environment variables. Avoid names such as x, y, i, qty, avg, tmp, req, res or data1 when a descriptive name exists; prefer currentQuantity, averageDailyUsage, ingredientIndex, request, response and purchaseOrderDetails. Prefer explicit control flow, small functions, clear error messages and comments explaining business rules. No TypeScript, obscure one-liners or excessive abstractions. Proposed consistent double quotes and semicolons, editor config and formatting with tabs. SQL parameterized; no hardcoded real passwords. Include a README with setup commands, plan configuration, architecture summary, demo logins, test instructions, reset behavior and walkthrough. Document assumptions rather than claiming real integrations or AI.

## 14. Implementation sequence

Build the foundation and authentication first, then inventory/batches and recipes, POS deduction and usage history, forecasting/waste, restocking and delivery recording, daily specials, plan and role restrictions, and UI polish. Test every service and workflow as it is integrated. Preserve module ownership described in Section 13. Do not begin before explicit approval.

## 15. Seed data, reset and 15-minute demonstration

Use one fictional casual restaurant in the shared database (proposed name AllYaw Demo Kitchen) serving burgers, sandwiches, fries and salads. Seed roughly 8–12 ingredients, 4–6 dishes, recipe amounts, distinct unit types, multiple batches of at least one ingredient, a near-expiration batch, an expired batch, a low-stock item, an item just above threshold that falls below after a sample order, seven days of example usage, a pending incoming delivery and a received delivery. Date values relative to reset/seed day so the scenario works next week; identify historical usage as seeded demo data, not actual restaurant sales. Seed demo manager and employee accounts with the documented default credentials. Seed a single baseline for both plans; do not automatically overwrite changed data on ordinary startup. Manager-only reset must require explicit confirmation, reset the shared demo database and return to a known baseline while preserving current plan and valid demo credentials (D09). Both plans see the reset because they share data. Clearly warn that this erases demo inventory, recipes, orders, deliveries and specials history.

### 15.1 Fifteen-minute presentation plan

| Time | Demonstration |
|---|---|
| 0–1 min | Explain problem, product and scope of simulations |
| 1–3 min | Manager login, dashboard, stock grid, multiple expiration batches |
| 3–5 min | Show recipe; submit customer order in POS tab and watch stock change |
| 5–7 min | Show seven-day usage and forecast, low-stock alert |
| 7–10 min | HighYaw bulk request, edit lines, manager approve/send and confirm stock unchanged |
| 10–12 min | Confirm shipment received, show batches/inventory and history |
| 12–13 min | Show predicted waste, activate 10% special and demonstrate POS price |
| 13–14 min | Demonstrate employee access restriction; switch to LowYaw in Settings, show shared data and prefilled manual order form; briefly record an external order without changing current stock |
| 14–15 min | Show persisted data and closing summary/questions |

Use one running app, manager and employee in separate browser profiles; switch plan through Settings. Prepare a screenshot/video as backup. Rehearse, use synthetic data and reset before the actual demo. Exact deadline should be confirmed by the team.

## 16. Acceptance tests and definition of done

| Test | Pass condition |
|---|---|
| T01 Authentication | Seeded manager/manager123 and employee/employee123 work (or configured overrides); invalid credentials rejected; logout protects API; registration absent |
| T02 Role enforcement | Employee direct API attempts to edit stock, approve purchases, receive shipments and reset fail |
| T03 Plan enforcement | LowYaw displays recommendations but has no actionable auto drafts or active specials; direct premium actions rejected; external manual recording works |
| T04 Inventory CRUD | Add/edit/archive correctly; fixed columns always visible; changes persist |
| T05 Units | kg/g and L/mL conversions correct; incompatible and invalid quantities rejected |
| T06 Batch FEFO | Earlier usable batch consumed first; expired stock excluded; nearest expiry updates |
| T07 POS deduction | Correct multi-dish ingredient aggregation and deduction, including multiple batches |
| T08 Insufficient stock | Whole order rejected with no partial writes/negative stock |
| T09 Duplicate POS event | Retried event does not deduct twice |
| T10 Usage history | Only sales consumption affects demand average; 24h and seven-day calculations correct |
| T11 Forecast | Six horizons correct; zero/no history distinct; expirations and approved incoming deliveries included |
| T12 Automatic bulk restock | Eligible lines grouped; no duplicate pending draft; outstanding shipments reduce need |
| T13 Approval | Manager can review/edit and approve; no real external action or stock increase on sending |
| T14 Manual order | LowYaw manager sees calculated recommendation, opens prefilled form or blank form, records supplier, actual quantity and expected arrival date/time; incoming delivery created, current stock unchanged; no automatic submission; new ingredient can be ordered without phantom stock |
| T15 Receipt | Manager confirms quantities/expiry, adds stock once, history correct; employee forbidden |
| T16 Specials | Eligible existing dish recommended and activated at 10%; POS applies exact discounted price; expired/unavailable ingredients excluded; LowYaw blocked |
| T17 Notifications | Live counts reflect changes and resolve; no emails |
| T18 Persistence | Restart does not reset database; both roles and both plans share the same restaurant and inventory |
| T19 Demo reset | Manager confirmation required; reseeds shared data; both plans see reset; selected plan retained |
| T20 UI and documentation | Responsive, readable, functional pages with loading/error/empty states; clean setup README |

Additional acceptance tests:

| Test | Pass condition |
|---|---|
| T21 Expiration ranges | Known date and earliest range cutoff work; defaults prefill receipt dates; invalid ranges rejected; old batches unaffected by default edits |
| T22 Predicted waste | Single-batch 10 kg / 2 kg per day / two demand days yields 6 kg; multiple batches allocate demand only once via FEFO; insufficient history labeled |
| T23 Plan switching | Manager-only switch persists inventory/history; auto drafts suspended in LowYaw; manual orders and existing receipts still work; upgrade reconciles without duplicate orders |
| T24 Discount lifecycle | Manager activation applies exact cents-based discount at POS; employee cannot activate; archived dish, end of day, cutoff, depletion, or downgrade removes effective discount; prior order prices unchanged |
| T25 Local development | Root npm install and npm run dev launch both services on documented ports; explicit plan profiles use identical database path |
| T26 Receipt defaults and discrepancies | Actual quantities and range-derived dates recorded; repeated receipt does not duplicate stock; final shortage can trigger fresh restock |
| T27 Manual versus automatic threshold demo | Seed 6 kg chicken, threshold 5 kg, target 15 kg; sell ten 200 g sandwiches, observe 4 kg and 11 kg recommendation in both plans; HighYaw creates draft, LowYaw only recommendation; order confirmation leaves stock unchanged until receipt. |
| T28 Manual delivery scheduling | A changed manual order quantity and expected arrival time persist; forecast includes the scheduled shipment only as future expected stock. |

When authorized, implement and test database and services first, then API, then React workflows and UI polish. Run automated service tests and API integration tests against temporary databases; perform full browser smoke tests in both plans and both roles. Document any tests not run and actual limitations. A source ZIP or repository-ready files should not be considered complete unless the agreed acceptance tests have passed or remaining failures are clearly disclosed. No npm/network installation, deployment, Git push or application testing is undertaken as part of this spec-only turn.

## 17. Sources, decision register and approval

### 17.1 Source references

Source references used throughout this document:

- **S1 — Activity 1 REVISED.pdf:** initial product concept, customer problem and Lean Canvas.
- **S2 — Activity 2 - REVISED (1).docx:** §2 go-to-market and tier descriptions; §3 customer discovery; §4 revised Lean Canvas; §5 personas; §6 MVP, rendered pages 19–20.
- **S3 — Activity 3.pdf:** revised elevator pitch, page 2; business context and product direction.
- **S4 — MVP Requirements.pdf:** pages 1–5, primary and secondary objectives, database, prediction durations, ordering, usage trigger, food recommendations, gridsheet, user data and screens.
- **S5 — User decisions:** answers to questions 1–38 and D01–D17, including the explicit confirmation of expiration-range planning and historical waste prediction. Subsequent discussion approved the proposed remaining defaults and clarified LowYaw external order recording and demo authentication.

MVP Requirements governs engineering requirements; later agreed user decisions supersede conflicting older technology or scope choices. Activities 1–3 provide product and business context.

### 17.2 Decision register

No further mandatory clarification questions remain. The user agreed to the functional requirements, including LowYaw recording and seeded credentials. The following records the decisions; engineering defaults not directly stated in the team documents are disclosed for final review.

| ID | Final decision |
|---|---|
| D01 | One shared SQLite database across LowYaw/HighYaw; preserve inventory and history. |
| D02 | Basic forecasts available in both tiers. |
| D03 | Automatic bulk purchase preparation at/below usable-stock threshold only; forecasts warn earlier. |
| D04 | One final receipt per shipment with actual quantities and discrepancy note; no backorders. |
| D05 | Keep expired stock visible, exclude from usable inventory; manager disposal. |
| D06 | Reject entire simulated order on insufficient usable stock. |
| D07 | Manager activates 10% daily specials; discounted prices applied in simulated POS. |
| D08 | Automatic expiration and waste prediction; manager-only exceptional stock corrections; no employee report workflow. |
| D09 | Manager-confirmed reset of shared demo data, relative dates. |
| D10 | Simulated POS/supplier; no actual external integration or purchases. |
| D11 | Standard local npm install and npm run dev, with plan-specific commands. |
| D12 | Manager Settings plan switch plus environment profiles. |
| D13 | Known date or estimated range; configurable ingredient shelf-life defaults; use earliest date. |
| D14 | Prioritize predicted unused ingredients for daily specials using historical consumption. |
| D15 | Automatically deactivate specials at end of day, expiration, or unavailability; allow manual deactivation. |
| D16 | Keep manager-only manual inventory corrections. |
| D17 | Downgrade preserves data/submitted orders; suspends auto drafts and deactivates specials. |
| D18 | Both plans calculate suggested order quantities; LowYaw records actual external orders with supplier, ingredients, quantities and arrival date/time; no simulated submission or immediate stock increase. |
| D19 | Fully functional login/logout and authorization, seeded manager/manager123 and employee/employee123, no registration. |

Engineering defaults include conservative cutoff at the start of the local date, seven completed days of demand history, five-second polling, integer cents, one running backend, and no automatic special reactivation. The exact UI layout, database adapter and dependency versions remain implementation choices, not additional features. No new features have been silently added in this revision; the major changes are context-first organization and explicit purchase/authentication workflows.

Known limitations: simulated integrations are not live POS/supplier connections; historical forecasts are estimates rather than food-safety guarantees; instructor acceptance of simulation and remote repository contents are not independently verified; production security, billing and deployment are out of scope. A partial local scaffold from an earlier misunderstanding is not approved application code. No application code or repository changes were made during this revision.

**Approval gate:** Satisfied by the user’s request to implement this specification. This document describes the requirements; see IMPLEMENTATION_NOTES.md for completed work and verification limitations.

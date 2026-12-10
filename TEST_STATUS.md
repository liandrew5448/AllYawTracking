# Verification status

## Current status (December 9, 2026 — Kevin, `kevin-testing` branch)

Environment: Windows 11, Node 26.15.0, npm 11.21.3.

| Check | Result |
| --- | --- |
| `npm test` | **39 passed, 0 failed, 0 skipped**, including all 7 stress tests |
| `node --test backend/tests/stress.test.js` | **7 passed** in a separate run |
| `npm run build` | Passed with Vite 6.4.5 and build output directed to a temporary directory |
| Playwright browser workflows | Passed in headless Chrome 158 with separate manager and employee sessions in both plans |
| `npm audit` | **0 known vulnerabilities** (6 affected packages before the upgrades) |
| `node scripts/benchmark.js` | See performance table below |

Initial debugging baseline: 12 passed and 1 failed. The failing HTTP integration test had been skipped in the original authoring run.

All tests use isolated databases (`:memory:` or a temporary directory). They never touch `data/allyawtracking.sqlite`.

### Bugs found and fixed

| ID | Severity | Bug | Fix | Test |
| --- | --- | --- | --- | --- |
| BUG-1 | Medium (spec T03) | In LowYaw, invalid fields on premium routes could trigger **400** before the plan check. | Check `requireHighYaw` before validating approval, draft-edit, draft-cancel, and special-activation inputs. | `api.test.js`, `BUG-1` |
| BUG-2 | High (food safety, spec §4.2) | Correcting a batch to method "range" without dates derived new dates from **today** plus shelf-life defaults, silently **extending** an existing cutoff (lettuce Dec 11 → Dec 12). Reachable through the API; the UI always sends dates. | Batch corrections must supply explicit dates; defaults still prefill new receipts (`inventoryService.js`). | `BUG-2` |
| BUG-3 | Medium (spec §5) | A reused POS event ID could silently discard a different order, and malformed quantities could match the retry signature. | Validate servings before checking the event ID. Valid equivalent retries are idempotent, changed orders return **409**, and malformed lines return **400**. | `BUG-3`, POS stress cases |
| BUG-4 | Low | Arrival parsing accepted ambiguous dates and rolled impossible calendar dates into the following month. | Require ISO-8601 with an explicit timezone and validate the calendar date before converting to UTC. | `BUG-4` |
| BUG-5 | Low (UX) | Creating an ingredient or dish with the name of an **archived** one failed with "already exists", although the archived record is invisible. | Clearer message telling the manager an archived record reserves the name (names stay unique for history). | `BUG-5` |
| BUG-6 | High (performance) | Inventory and usage calculations scanned entire movement histories. The indexed replacement could also misorder older timestamps that omitted milliseconds. | Keep indexed local-day and rolling-window sums and the recent-activity index. Normalize legacy movement timestamps in a one-time SQLite migration and use fixed millisecond precision for new movements. | `PERF` (DST and legacy millisecond boundary), `STRESS: one year of history` |
| BUG-7 | Medium (demo on a second device) | The POS used `crypto.randomUUID()`, which browsers only provide on HTTPS/localhost. A tablet using `http://<LAN-IP>:5173/pos` could not submit orders. | Fallback to `crypto.getRandomValues` (`frontend/src/pages/POS.jsx`). | Manual (browser API; not covered by Node tests) |
| BUG-8 | Low (tooling) | The launcher could report success when a child failed or was terminated by a signal. | Preserve the first nonzero exit code, report unexpected signal exits and spawn errors, and handle requested shutdown separately. | `dev.test.js` |

### Performance baseline and current rerun

`node scripts/benchmark.js` reports in-memory medians of five measurements in milliseconds. The original debugging pass recorded the baseline. The current rows are from this rerun. Reconciliation and dashboard polling are scheduled every five seconds.

| Scenario | Movements | POS order | Dashboard | Inventory | Menu | Purchase orders | Reconcile |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Seed only — before | 128 | 3 | 12 | 0 | 1 | 1 | 2 |
| Seed only — current | 128 | 4 | 14 | 0 | 1 | 1 | 2 |
| 1,000 orders today — before | 3,958 | 37 | 141 | 7 | 16 | 0 | 23 |
| 1,000 orders today — current | 3,958 | 13 | 34 | 2 | 4 | 0 | 8 |
| 5,000 orders today — before | 19,183 | 182 | 720 | 35 | 93 | 0 | 119 |
| 5,000 orders today — current | 19,183 | 37 | 105 | 8 | 17 | 0 | 26 |
| 365 days of history — before | 365,128 | **2,782** | **12,737** | 633 | 1,200 | 650 | **1,853** |
| 365 days of history — current | 365,128 | 5 | 20 | 1 | 1 | 1 | 2 |

The indexed sums only read movements in the relevant time windows. Older history has much less impact, and a higher volume of movements inside those windows still increases polling cost. These are local in-memory measurements and exclude the one-time migration cost.

### Stress tests (`backend/tests/stress.test.js`)

- 120 concurrent POS orders against stock for 30 sandwiches: exactly 30 accepted, 90 rejected with 409, no negative stock.
- 60 concurrent retries of one POS event: exactly one order, stock deducted once.
- 40 concurrent approvals of one HighYaw draft: exactly one submission and one delivery, and stock unchanged (T13).
- 25 concurrent receipts of one delivery: stock credited exactly once.
- 125 mixed concurrent requests (sales, plan switches, approvals, manual orders, dashboard): no 5xx errors, at most one automatic draft, every submitted order has a delivery.
- Four workers writing to one SQLite file produced no lock errors or overselling. For their first shared event, exactly one worker created the order, the other three received the same order ID as a duplicate, and the ledger recorded one 200 g chicken deduction.
- The concurrent write scenarios check that each batch's remaining quantity equals the sum of its movements.

### Edge cases verified against SPECIFICATION.md (`backend/tests/regression.test.js`)

Expired stock is never consumed and stays in physical stock (T06). A batch is unusable from the start of its cutoff date. Repeated dish lines are aggregated before the stock check, with no partial deduction (T07/T08). Invalid POS payloads (0, negative, fractional or text servings, more than 1000 servings, unknown or archived dish, missing event ID) return 400 and change nothing. A duplicate receipt is rejected with 409. An already-expired receipt is retained but unusable (T15/T21/T26). An all-zero receipt requires a discrepancy note (D04). LowYaw never creates automatic drafts (T03/T27). Ten plan round-trips keep exactly one draft and never reactivate specials (T23/T24). Waste, receipts and adjustments do not affect the demand average (T10). The HTTP layer handles malformed JSON (400), wrong content type (415), bodies over 256 KB (413), bad IDs (400/404), forged cookies (401) and oversized passwords (401). Employees receive 403 on all 21 manager-only mutations and can still read every operational page (T02). Every HighYaw-only action returns 403 in LowYaw (T03).

### Browser verification

Playwright Core 1.65.2 drove headless Chrome 158 against the production build and the real API on loopback. Each scenario used a fresh in-memory demo database. The browser used an Eastern timezone to verify that arrival inputs and expiration follow Pacific time.

| Workflow | Verified result |
| --- | --- |
| Inventory, both plans | Manager created and edited an ingredient, added a batch, recorded waste and archived it after disposal. Employee could view inventory and was denied write access. |
| POS and forecasts, both plans | Both roles placed sales. Ten sandwiches reduced chicken from 6 kg to 4 kg. Forecasts showed all six horizons, predicted waste and upcoming receipts. Valid retry IDs were idempotent, and malformed or conflicting retries were rejected. |
| Orders and deliveries | LowYaw showed an 11 kg chicken recommendation and denied approval. HighYaw let the manager edit and approve one draft, creating a delivery without crediting stock. In both plans, the manager recorded a manual order and received a partial shipment with a discrepancy note. Employees saw read-only shipments, and repeated receipt attempts did not credit stock again. |
| Daily specials | HighYaw manager activated a 10% salad discount, employee POS charged $10.80, and switching to LowYaw restored $12. Switching back did not reactivate it. LowYaw hid and denied specials. |
| Pacific midnight | With both pages open, advanced browser and server clocks from 23:59:59.900 to 00:00:00.000 Pacific. On the next poll, 6 kg of chicken remained physical stock but became unusable, sandwich sales were blocked, and the salad discount ended. |
| Validation and retry | Missing fields, zero manual quantity and missing discrepancy notes were blocked. The UI rejected a nonexistent Pacific time at the spring DST transition, and the API rejected February 30. Rapid double-clicks produced one order, approval or receipt. A lost POS response was retried with the same event ID and deducted stock once. The browser POS ID fallback worked with `randomUUID` disabled. |

Chrome initially recorded unnecessary 404s after ingredient archival and 401s after sign-out. The frontend now skips refreshes for deleted record details and after logout. The rerun produced no unexpected HTTP or transport failures and no JavaScript errors or console warnings. Expected sign-in 401s and the deliberately dropped POS response were observed.

### Login concurrency

In a separate loopback test with 50 concurrent wrong-password logins, health requests took 1,476–1,711 ms with synchronous verification and 3–4 ms with asynchronous verification. The asynchronous probes completed while 20–47 login requests were still pending. All login attempts returned 401 in both runs.

### Known limitations

- **Login bursts still consume worker-pool capacity.** Request-time password verification uses asynchronous scrypt. Seed generation still hashes synchronously. The local demo has no login rate limiting.
- **Username enumeration by timing.** A login for an unknown username skips hashing and returns faster than a wrong password does. Local-demo only.
- **Orphaned servers on Windows.** Force-stopping the `npm run dev` wrapper left both isolated servers responding. Force-stopping the Node launcher directly stopped its servers in this environment. A hard kill bypasses the wrapper's shutdown handlers and can leave the default ports occupied. Use Ctrl+C for normal shutdown. The isolated test servers were stopped after verification.
- **Drafts accept lines from another supplier.** A manager may add an ingredient whose preferred supplier differs from the draft's supplier. This is left as manager discretion.
- **Outside browser coverage:** a real second LAN device, other browser engines, visual QA, and the remaining presentation steps beyond the flows listed above. The launcher regression tests exercise failure outcomes with stubbed children.

### Files changed

- Source: `backend/src/app.js`, `backend/src/database/{database.js,schema.sql}`, `backend/src/services/{customerOrderService,inventoryService,predictionService,recipeService,utilities}.js`, `frontend/src/pages/POS.jsx`, `scripts/dev.js`.
- Tests and tools: `backend/tests/{dev,regression,stress}.test.js`, `backend/tests/helpers/{httpServer,orderWorker}.js`, `scripts/benchmark.js`.
- Browser follow-up: `frontend/src/services/api.js` and `frontend/src/pages/Inventory.jsx` for refresh handling, and `backend/src/services/authenticationService.js`, `backend/src/app.js` and `backend/tests/services.test.js` for asynchronous login verification.
- Express was upgraded to 4.22.3 and Vite to 6.4.5 within their existing major versions. Vite 6.4.4 still returned one advisory. The final lockfile passed `npm audit` without a forced fix.

## Original authoring status (before this pass)

- Node 22.16.0: `npm test` completed with 12 passing service tests, 0 failures, 1 skipped HTTP integration test.
- Tested core cases: seeded login/session lifecycle, inventory CRUD, unit conversions, FEFO, atomic and duplicate POS events, historical demand, forecast/waste, HighYaw bulk requests, manual LowYaw orders, actual receipt/discrepancies, discounts, expiration ranges, plan switching, dashboard alerts, persistence/reset, recipe edits.
- Not verified at that time: actual Express requests, npm dependency installation, production frontend build, browser end-to-end workflows and visual quality.
- This is a source deliverable, not a deployed or production-certified application. The specification is included as the target requirements, not proof that each acceptance criterion was independently passed.

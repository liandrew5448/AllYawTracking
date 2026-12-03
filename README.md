# AllYawTracking

Make the Right Choice, We'll handle what's Left.

A local classroom MVP for independent restaurant inventory management. React + Vite, Express, JavaScript and SQLite (Node's built-in `node:sqlite`). The POS and supplier are simulations; the inventory, forecasting, ordering and discount logic are persistent and functional. See `SPECIFICATION.md` for the approved product requirements.

## Getting started (Mac, Windows or Linux)

Use Node.js 22.13 or later (Node 22 LTS recommended) with npm. Check `node -v` first. From the extracted project folder containing `package.json`:

```bash
npm install
npm run dev
```

Open http://localhost:5173. The API runs on http://localhost:3000. The POS is at http://localhost:5173/pos. Stop both servers with Ctrl+C. No database server or paid API key is required. The database is created and seeded on first startup; later restarts retain it. Node 22 may print an experimental SQLite warning; this is expected.

### Demo accounts

| Role | Username | Password |
| --- | --- | --- |
| Manager (admin) | manager | manager123 |
| Employee (user) | employee | employee123 |

These are local demo credentials only. Login/logout and server-side sessions are implemented; no registration or password recovery. Use a private browser window for a separate employee session.

### Plans and configuration

HighYaw is the first-run default. Managers can change plans in Settings. Alternatively stop the running app and use `npm run dev:lowyaw` or `npm run dev:highyaw`. Both use `data/allyawtracking.sqlite`. A normal restart retains the selected plan. Do not run competing backend processes against the shared file.

Optional: copy `.env.example` to `.env` before first startup to customize the port, database path or seed credentials. Existing user passwords do not change on restart. Keep `.env` and SQLite files out of Git. The example profiles document the two plan values; the npm profile commands set the environment override directly. Do not expose this demo to the public internet.

## Architecture

- `frontend/src/pages`: dashboard, inventory, menu, POS, forecasts, purchasing, deliveries, specials, settings and login.
- `frontend/src/components`: shared UI, layout and navigation.
- `backend/src/database`: schema, connection and relative-date seed data (Andrew).
- `backend/src/services/inventoryService.js`: batch inventory, units and ledger.
- `backend/src/services/customerOrderService.js`: POS event and FEFO consumption (Adam).
- `backend/src/services/predictionService.js`: seven completed days of usage, stock and waste forecasts (Brandon).
- `backend/src/services/authenticationService.js`: credentials and sessions (Jacob).
- `frontend/src/pages/Dashboard.jsx`: overview (Kevin).
- `backend/src/services/purchaseOrderService.js`: recommendations, drafts, manual orders, approvals and receipt.
- `backend/src/services/recommendationService.js`: daily specials and lifecycle.
- `backend/src/app.js`: Express routes and authorization.

Quantities are stored in grams, milliliters or whole pieces, with kg/L conversions. Each expiration range uses the earliest date as a conservative cutoff. Forecasts simulate demand and scheduled deliveries without changing actual stock. Food safety still requires physical inspection; seeded shelf lives and historical usage are fictional. All supplier submissions are simulated. No AI API, real billing or live POS sync is included.

## 15-minute demonstration

1. **0–3 min:** Sign in as manager. Choose HighYaw in Settings and reset the shared demo data if rehearsals have changed it (type `RESET` to confirm). Show the dashboard and inventory batches. Chicken starts at 6 kg with a 5 kg threshold and 15 kg target.
2. **3–5 min:** Open Menu & Recipes and show the 200 g chicken sandwich recipe. Open POS in another tab, add ten sandwiches and submit. Inventory drops to 4 kg. Dashboard updates on the next poll.
3. **5–7 min:** Show Forecasts. Explain the seven completed days, six horizons, incoming delivery assumptions and projected shortages. The lettuce baseline before customer sales is 10 kg, 2 kg/day and two days until cutoff, producing 6 kg projected waste; current numbers can change after the sandwiches.
4. **7–10 min:** In Order Requests, show the bulk draft with 11 kg chicken suggested (plus other eligible items). Edit if desired and approve simulated submission. Current stock does not increase yet.
5. **10–12 min:** In Deliveries, open the incoming shipment and confirm actual quantities and verified expiration ranges/dates. Only receipt increases stock. Show delivery history.
6. **12–13 min:** Open Daily Specials and activate an eligible salad special. The POS applies 10% off the base price, with no payment processing. Submit a salad order if desired.
7. **13–14 min:** Sign in as employee in a separate private window and show restricted controls. Switch the manager's plan to LowYaw; data persists, automatic drafts are suspended and discounts end. Show calculated recommendations and the manual order recording form. Record an externally placed order with an expected arrival date/time; inventory remains unchanged until receipt.
8. **14–15 min:** Refresh to show persistence and summarize the benefits and simulation limitations.

## Tests and verification

```bash
npm test
npm run build
```

`npm test` runs Node's service tests on isolated test databases and the HTTP integration test if Express is installed. The source was prepared with Node 22.16.0: 12 service tests passed, zero failed, and one HTTP test was skipped because the package registry was inaccessible in the authoring environment. JSX syntax was checked during implementation. Dependency installation, Vite production build, Express HTTP integration and actual browser smoke testing were not completed there. Run these locally before the classroom demo; do not assume all 28 specification acceptance criteria have been independently verified. The first run on your Mac needs npm registry access. No lockfile could be generated in the authoring environment.

## GitHub

Copy the extracted project contents into your team's existing clone, including the safe dotfiles. Review with `git status`, run the tests, then commit and push using your team's normal process. This package has not been pushed to the remote repository. Do not commit local credentials, database files or node_modules.

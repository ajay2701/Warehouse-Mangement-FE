# Warehouse Management System — UI

A small warehouse management application: a 5×5 warehouse floor (A1–E5) where technicians load and unload pallets, auditors inspect occupancy and history, and admins manage users.

This repository is the **React + TypeScript UI**. The API is a separate Django REST Framework repository.

## Links

| What | URL |
|---|---|
| UI repository | https://github.com/ajay2701/Warehouse-Mangement-FE |
| API repository | https://github.com/ajay2701/Warehouse-Mangement-BE — setup guide: [API README](https://github.com/ajay2701/Warehouse-Mangement-BE/blob/main/README.md) |
| Hosted UI | https://exam.appsmaster.info |
| Hosted API | https://exam.appsmaster.info (base URL; endpoints under `/api/`, readiness at [`/health/`](https://exam.appsmaster.info/health/)) |
| Browser login URL | https://exam.appsmaster.info/login |

The UI and API share one HTTPS origin: nginx serves the built UI and forwards `/api/` and `/health/` to the API. See the API README, "Local vs hosted".

Further documentation:

- [DESIGN.md](DESIGN.md) — interpretation of the brief, architecture, permissions, validation, trade-offs
- [AI_USAGE.md](AI_USAGE.md) — how AI tools were used and how output was verified

## Supported runtimes

| Runtime | Version |
|---|---|
| Node.js | 22 LTS (≥ 22.22) or 24 LTS, set in `package.json` `engines`. Required by Vite 8 and React Router 8; odd-numbered releases (23, 25) aren't supported |
| npm | 10 or 11 |
| Browser for tests | Chromium (installed via Playwright) |

Stack: React 19, TypeScript 7, Vite 8, [Mantine](https://mantine.dev) 9 (UI components and charts, on [Recharts](https://recharts.org) 3), [Tabler icons](https://tabler.io/icons) 3, React Router 8, [TanStack Query](https://tanstack.com/query) 5 (server data and polling). All MIT licensed.

## Demo accounts

| Role | Username |
|---|---|
| Admin | `demo_admin` |
| Auditor | `demo_auditor` |
| Technician | `demo_technician` |

Hosted passwords are **not** published here. For local runs, the API seed command creates these accounts from the `EVAL_*` environment variables below.

## Local setup

1. Start the API first (see the [API README](https://github.com/ajay2701/Warehouse-Mangement-BE/blob/main/README.md)): migrate, seed, runserver.
2. Install and start the UI:

```bash
cp .env.example .env        # then edit values; .env is git-ignored
npm install
npx playwright install chromium
npm start                   # honours HOST and PORT
```

## Environment variables

| Variable | Used by | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | app | Base URL of the API, e.g. `http://127.0.0.1:8000` (default). Must be absolute http(s); a trailing slash is removed |
| `REACT_APP_API_BASE_URL`, `API_BASE_URL` | app (fallbacks), tests | Used if `VITE_API_BASE_URL` is unset, in that order |
| `HOST`, `PORT` | dev server | Bind address and port for `npm start` (default `127.0.0.1:5173`). The port is strict: if it's taken, `npm start` exits with an error instead of moving to another port. An invalid `PORT` also stops it |
| `UI_BASE_URL` / `BASE_URL` | tests | UI under test |
| `PLAYWRIGHT_JSON_OUTPUT_FILE` | tests | Path for the full JSON report |
| `EVAL_ADMIN_USERNAME`, `EVAL_ADMIN_PASSWORD` | tests | Admin login |
| `EVAL_AUDITOR_USERNAME`, `EVAL_AUDITOR_PASSWORD` | tests | Auditor login |
| `EVAL_TECHNICIAN_USERNAME`, `EVAL_TECHNICIAN_PASSWORD` | tests | Technician login |

See [.env.example](.env.example). Use your own disposable values locally; never commit real passwords.

Values in the real environment win over `.env`. The API URL is fixed when `npm start` or `npm run build` runs (see [config/env.ts](config/env.ts)), so restart after changing it.

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Vite dev server on `HOST`:`PORT` |
| `npm run build` | Type-check, then a production build into `dist/` |
| `npm run typecheck` | `tsc` for the app (`src/`), the Node-side config and unit tests, and the Playwright specs |
| `npm run test:unit` | Unit tests for the pure logic: env/config, API client, token store, session, redirects, page access (Node's built-in test runner, 10 s per-test timeout) |
| `npm test` | Playwright end-to-end suite (headless Chromium, needs the UI and API running) |
| `npm run test:install` | Downloads Playwright's Chromium (`playwright install chromium`) |

## Tests

### End-to-end (Playwright)

The suite drives the **running** UI in headless Chromium and also calls the **running** API directly, to check the server refuses what the UI hides. It does not start servers (no `webServer`): start both first.

```bash
npm run test:install
```

```bash
npm test
```

Needs (from the environment, or a git-ignored `.env`; real variables win):

- `UI_BASE_URL` or `BASE_URL`: the UI. Without either, `http://HOST:PORT` as `npm start` uses.
- `API_BASE_URL`: the API (falls back to `VITE_API_BASE_URL`, `REACT_APP_API_BASE_URL`).
- All six `EVAL_*` variables: the same values the API's `seed_demo` used. A missing one stops the run at once, naming it. Passwords are never printed.

Before any test runs, a setup step checks both servers answer and fails with one clear message if not. The run then exits non-zero.

**Reports:** `list` on the console, and a full JSON report (every test, not only failures) at `PLAYWRIGHT_JSON_OUTPUT_FILE` (default `test-results/results.json`). On a failure, a screenshot and trace are kept in `test-results/artifacts/`.

**Data and repeatability:** the tests log in only with the seeded demo accounts and don't depend on leftovers from an earlier run, so the suite can be re-run against the same database. Stock changes are always undone. The user admin tests create throwaway users (`e2e-…`, random passwords, never printed) and leave them behind, deactivated or not: users can't be deleted, by design, so each run adds about six. The demo accounts are never changed. They run one at a time (`workers: 1`): the API keeps one token per user, so a test that logs out would end a parallel test's session as the same user.

**Login rate limit (required setting):** a full run logs in about 60 times within roughly four and a half minutes (each test starts from a fresh login, so no test depends on another's session). The API allows only 20 logins per minute by default, which a single run exceeds, so start the API with a higher `LOGIN_THROTTLE_RATE`. The API's `evaluation.json` already sets `300/min`; locally, use the same. If it's too low, the failing tests say so (`429`, with a hint).

**What it covers so far:**

| Area | Checks |
|---|---|
| Connection | The login page reaches the API (URL mapping and CORS) |
| Login | Each role logs in through the form, gets its own menu, and the stored token is accepted by the API as that user. Wrong password shows the API's message and stores nothing. An empty form isn't sent |
| Access | Technician is refused `/users` and `/dashboard`, auditor `/users`, in the UI ("Not available for your role") **and** by the API (403). Admin opens every page |
| Redirects | A deep link returns to the page after login. `?next=//other-site` stays in the app |
| Session end | Logout clears the browser and the server rejects the old token (401). A token ended on the server sends the UI back to login with a notice |
| Warehouse map | Grid has exactly the API's rows × columns; every cell's state and the counts match `GET /api/locations/`. Legend and every cell say their state in words; free is green, occupied red, A1 distinct (colour and dashed border). A pallet loaded by another session appears within 5 s, and disappears after unloading (the test restores the stock). A failed refresh keeps the last map with a warning. After logout the next user doesn't see the cached map. Phone (375 px): no sideways page scroll, no state word cut off |
| Cell details | An occupied cell shows pallet number, barcode, product, quantity, loaded at/by exactly as the API has them; free cells and A1 say what they are. Keyboard: Enter opens, Escape closes, focus returns to the cell, Tab moves between cells. `?cell=` links open it (any case), Back and the close button close it, an unknown code says so. Another session unloading the pallet while it's open shows a notice within 5 s (the test restores the stock). Phone: opens from the bottom and fits the screen |
| Load and unload | A technician loads through the dialog: success message, the cell turns occupied within 2 s (refreshed right after the request, not at the next poll), counts go up, and the API stores exactly what was typed with `loaded_by`. Unload from the details asks first (Cancel changes nothing), then the cell is free in the UI and the API. "Load a pallet here" pre-selects the cell. The form flags empty fields and a non-whole quantity without sending anything. API refusals (duplicate pallet number 409, quantity over the API's limit 400) appear on that field with the API's message. A stale map (this browser's map frozen, another session takes the cell) gets the real API's 409 on the destination field, then the map catches up. A cell taken while the form is open is flagged before sending. Unloading a pallet already unloaded elsewhere shows the API's 409 message. An auditor sees neither action and the API answers 403 to both. Phone: the load form works full screen. A hidden tab stops polling and catches up when shown. Every test restores the stock |
| Two people at once | Technician and auditor in two separate browser contexts: the technician loads and then unloads through the UI; each change reaches the auditor's map within 5 s by polling alone |
| Shuttle | Each role sees identifier, status label, battery % (also as a labelled progress bar) and last change exactly as `GET /api/shuttles/` returns them, one card per shuttle. Intercepted answers: three shuttles with low/medium/good battery in words and a status the UI doesn't know (its label still shown); no shuttle ("No shuttle is set up…"); API down (error, then Try again recovers). Phone: the card fits |
| Dashboard | Every count, each day's occupied/free/capacity and each stock row equal `GET /api/dashboard/`; the chart has one occupied and one free bar per day and states how a day is measured; today's point equals the warehouse page's counts; a load raises today's point and the load count, the unload undoes it (`unloads` +1); search filters the stock table. Phone: no sideways page scroll, the day table shows whole, codes stay on one line. Technicians are refused in the UI and with 403 (see Access). The seed's exact numbers aren't asserted: they're relative to the seed day |
| User admin | An admin adds a user through the form, then the API confirms each change on that user: they can log in with the role chosen; a role change applies to their existing session at once (`/api/auth/me/` capabilities); Deactivate asks first, then their session gets 401 and logging in fails; Reactivate lets them log in again. Setting someone's password ends their session and only the new one works; changing your own needs the current password (missing and wrong are shown on that input), then logs this browser out and only the new one works (done on a throwaway admin, never the demo one). Your own card has no Deactivate and a locked role, and the API refuses both (`self_deactivate`, `self_demote`). Form: empty inputs and differing passwords are flagged without sending; a weak password shows every rule the API lists; an existing name in other letter case is refused on the username. A refused role change shows the API's message on that user and the role goes back. Every user, role and status equal `GET /api/users/`; search; API down then Try again; phone fit |
| Other floor sizes | The browser is served a 4×9 floor with a gap and a 12×30 floor (intercepted response, UI only) to show the grid follows the data; on a phone the big one scrolls inside the map |

### Unit tests

```bash
npm run test:unit
```

Pure logic (config, API client, token store, session, redirects, page access) under Node's built-in test runner.

### Recorded results

| Date | Command | Result |
|---|---|---|
| 2026-11-29 | `npm test` (Chromium, local UI + API on a freshly seeded SQLite DB, `LOGIN_THROTTLE_RATE=300/min`) | 15 passed, 0 failed, 0 skipped. Three back-to-back runs on the same database: 45/45 |
| 2026-11-29 | `npm test` (7.4 suite, 15 tests), two runs within a minute at the API's **default** rate limit | Second run: 13 passed, **2 failed** (login `429`). Expected; see "Login rate limit" above. The suite has grown since, so a raised limit is now needed for one run too |
| 2026-11-29 | `npm run test:unit` | 94 passed |
| 2026-11-29 | `npm test` after 8.1 (map), two back-to-back runs on the same database, `LOGIN_THROTTLE_RATE=300/min` | 24 passed, 0 failed, 0 skipped, both runs |
| 2026-11-29 | `npm run test:unit` after 8.1 | 105 passed |
| 2026-11-29 | `npm test` after 8.2 (cell details), two back-to-back runs, `LOGIN_THROTTLE_RATE=300/min` | 30 passed, 0 failed, 0 skipped, both runs |
| 2026-11-29 | `npm run test:unit` after 8.2 | 113 passed |
| 2026-11-29 | `npm test` after 8.3 (load/unload), two back-to-back runs, `LOGIN_THROTTLE_RATE=300/min` | 41 passed, 0 failed, 0 skipped, both runs |
| 2026-11-29 | `npm run test:unit` after 8.3 | 124 passed |
| 2026-11-29 | `npm test` after 8.5 (two-browser test), two back-to-back runs, `LOGIN_THROTTLE_RATE=300/min` | 42 passed, 0 failed, 0 skipped, both runs |
| 2026-11-29 | `npm test` after 8.6 (shuttle page), two back-to-back runs, `LOGIN_THROTTLE_RATE=300/min` | 49 passed, 0 failed, 0 skipped, both runs |
| 2026-11-29 | `npm run test:unit` after 8.6 | 130 passed |
| 2026-11-29 | `npm test` after 8.7 (dashboard), two back-to-back runs, `LOGIN_THROTTLE_RATE=300/min` | 55 passed, 0 failed, 0 skipped, both runs |
| 2026-11-29 | `npm run test:unit` after 8.7 | 136 passed |
| 2026-11-30 | `npm test` after 8.8 (user admin), two back-to-back runs, `LOGIN_THROTTLE_RATE=300/min` | 65 passed, 0 failed, 0 skipped, both runs |
| 2026-11-30 | `npm run test:unit` after 8.8 | 159 passed |
| 2026-11-30 | Fresh clones of both repos (Node 24, Python 3.13, new SQLite file via `SQLITE_PATH`, throwaway `EVAL_*` values, `evaluation.json` settings): `migrate`, `seed_demo`, `runserver`, `npm start`, then `npm run typecheck`, `npm run test:unit`, `npm test` | Typecheck clean; unit 162 passed; Playwright **65 passed**, 0 failed, 0 skipped, 0 flaky (JSON report complete) |
| 2026-11-30 | API `python manage.py test` on that fresh clone | 589 OK, 7 skipped (Postgres-only race tests, see the API README) |

Known gaps: only Chromium is used. Changing the demo admin's own password isn't tested end to end (it would break the suite's login); the same flow is tested on a throwaway admin.

## Known limitations

- Updates arrive by polling (the map every 3 s, the shuttle and dashboard pages every 10 s, only while the tab is visible), not push (WebSockets / SSE).
- One token per user, shared by their devices: logging out on one device ends the session on all of them (see DESIGN.md §8).
- The Playwright suite needs the API's `LOGIN_THROTTLE_RATE` raised (`300/min`, set in `evaluation.json`); at the default `20/min` a full run gets `429` on later logins. It runs on Chromium only, one test at a time.
- No screen or endpoint for resizing the grid (the model and service support it), and no shuttle simulation or job queue.
- Hosted demo: a single server with SQLite on its own disk and no automated backups (details in the API README, "Local vs hosted"). There are no cold starts.
- The UI drops a token once its `expires_at` has passed by the device's clock. On a device whose clock is wrong by more than the token lifetime (12 h by default), login shows a message asking to fix the clock.
- `npm run build` warns that the main JavaScript chunk is over 500 kB (588 kB, 180 kB gzipped after the redesign; mostly the UI component library). The chart library is split off and loaded only with the dashboard.
- The user list isn't paginated: the API returns every user, which suits a warehouse's staff but not thousands of accounts. Search filters in the browser.
- The UI uses client-side routes (`/users`, `/dashboard`, ...), so the static host must serve `index.html` for unknown paths (the hosted nginx does: `try_files $uri $uri/ /index.html`).

# AI usage

> Kept up to date during development. This describes the actual workflow; it is not a full conversation log.

## Tools used

- **Claude Code** (Anthropic, Claude Opus model) in the VS Code extension.

## Tasks AI supported

| Stage | What AI did | What I did |
|---|---|---|
| Brief analysis | Summarized the brief and listed hard requirements, pitfalls and open design decisions | Reviewed and chose the decisions recorded in DESIGN.md |
| Documentation | Drafted skeletons of README.md, DESIGN.md, AI_USAGE.md, the API README and the `.env.example` files | Reviewed; to be corrected against the final code |
| Backend scaffold | Created the venv, pinned dependencies, ran `startproject` | Ran `python manage.py check` (0 issues) and read the generated files |
| Backend settings | Rewrote `settings.py` to read env vars; wrote 17 subprocess-based settings tests | Ran `manage.py test config` (17/17 pass); confirmed the `migrate` test wrote only to a temp `SQLITE_PATH` |
| Health endpoint | Wrote the `/health/` view and 10 tests | Ran the tests (27/27 pass); started runserver and curled `/health/`. The curl showed a POST returns 403 (CSRF) where the test client gave 405, so I added a CSRF-enforcing test |
| `.env` support | Added python-dotenv loading with real-env precedence, plus 5 tests | Noticed `.env` wasn't being loaded. Verified 32/32 tests pass, and that `manage.py check` works with no exported variables |
| User model | Wrote the custom `User` with `role`, the DB check constraint, the role helpers and 17 tests | Read the generated SQL (`sqlmigrate`) to confirm the CHECK constraint exists; 49/49 tests pass; `makemigrations --check` reports no drift |
| Warehouse grid | Wrote the label helper, `Warehouse`/`Location` models, grid service and 48 tests | Read `sqlmigrate` output to confirm all constraints (CHECK + partial unique `WHERE` indexes); 97/97 tests pass; refined the design so retired cells keep history (one row per active period) |
| Pallet model | Wrote `Pallet` with partial-unique and check constraints, the occupied-shrink rule and 27 tests | Caught a design flaw (null location after unload would lose the warehouse for history) and changed it; mutation-tested the shrink rule (disabled it → test failed → restored); 124/124 pass |
| Audit log | Wrote the append-only `StockMovement` model and 15 tests | Removed a redundant `location` column after the 2.3 change; 139/139 pass; `makemigrations --check` clean |
| Shuttle model | Wrote `Shuttle` and 12 tests | Tested both battery boundaries (0 and 100 accepted; -1 and 101 rejected); 151/151 pass |
| Auth API | Wrote login/logout/me, expiring-token auth, throttling and 32 tests | Tests exposed a 401→403 downgrade (DRF needs an auth header scheme) → fixed with `get_authenticate_header`; curl smoke test of every endpoint plus CORS preflight; confirmed the fast test hasher applies only under `manage.py test` |
| Permissions | Wrote 3 capability-based DRF permission classes and 14 tests (role × endpoint matrix) | Mutation-tested: pointed `CanOperateStock` at the wrong capability → 4 subtests failed → restored; 197/197 pass |
| Load service | Wrote `load_pallet()`, the stock error classes and 42 tests | A back-dated test exposed a misleading error message → split into 'retired' vs 'not active yet'; two mutation checks; noticed the DB index catches a broken duplicate check, but only as a 500 → planned for 4.2; 239/239 pass |
| Load concurrency | Added IntegrityError → 409 translation and 9 race tests (threaded on Postgres) | Ran the full suite on local Postgres as well as SQLite; mutation-tested both layers and learned the unique index alone already guarantees one winner |
| Unload service | Wrote `unload_pallet()` and 23 tests | Chose unload by pallet id to stop stale clicks; a mutation survived (the backstop masked a removed check), so I added a no-writes test; corrected outdated DESIGN lines; 270 pass on SQLite and Postgres |
| Stock API | Wrote load/unload views, serializers, error mapping and 39 API tests | Removed a guard the AI added on a wrong assumption (a mutation showed Django already handles out-of-range ids); corrected a docstring that overstated the error shape; live curl smoke test |
| Map read API | Wrote the selectors, cell serializers, map/detail views and 31 tests | Checked actual SQL instead of trusting a guessed query count; mutation-tested the no-N+1 guarantee (17 vs 5 queries) |
| Movement log API | Wrote filtered, cursor-paginated `GET /api/movements/` and 29 tests | Decided who can access it (auditor/admin, documented as an interpretation); checked page stability under inserts; spotted a broken README table |
| Shuttle API | Wrote `GET /api/shuttles/` and 12 tests | Checked the brief's wording (one shuttle, all roles, DB-backed, no editing) against the endpoint |
| Dashboard API | Wrote the 7-day history (2-query aggregate), dashboard view and 38 tests | Mutation testing exposed a hidden coupling (window start derived from end-of-day) → refactored; fixed a misleading test name and a wrong DST test assumption; cross-checked the aggregate against the model querysets |
| User admin: list/create | Wrote `GET/POST /api/users/`, the case-insensitive username constraint, the shared error module and 32 tests | Ran on Postgres (which surfaced a time-of-day bug in an older movement test, now fixed); a mutation survived (the DB backstop masked the removed pre-check) → added a no-INSERT test; my first race test was wrong (the rival insert was inside our savepoint) |
| User admin: role/deactivate | Wrote `update_user()` (row locks + actor re-check), `GET/PATCH /api/users/<id>/` and 33 tests, including a real mutual-demotion race | Race tests run on Postgres (two admins demoting each other must leave one), repeated 5× for flakiness; SQLite exposed an overflow in `pk__in` that Postgres hid → switched to exact lookups; 5 mutations all caught |
| User admin: password | Wrote `set_password()` (shares the lock + actor re-check helper), `POST /api/users/<id>/password/` and 24 tests | Full suite on both DBs (508); 5 mutations all caught (tokens kept, no current-password check, no strength check, similarity against the wrong user, save forgotten) |
| Seed command | Wrote `seed_demo` (fixed sample plan through the real services, EVAL_* users, idempotent) and 32 tests that check the result through the dashboard API | Fresh-database run, then re-run: identical counts, history 2,4,5,5,7,6,6; a mutation survived (UTC date vs local date gave the same day in the test's time zone) → added tests where the local date differs from UTC; 6 of 6 mutations caught after that |
| Backend | TODO | TODO |
| Frontend scaffold | Hand-wrote the Vite + React + TS + Mantine scaffold, the env mapping (`config/env.ts`) and 11 unit tests | Checked current package versions and peer/engine ranges before pinning (Node 22/24 LTS, not 25); verified typecheck catches an error, the API URL is baked into the build, an invalid PORT and a busy port both stop `npm start`, and CORS allows the UI origin only. An over-broad `pkill -f vite` I ran (which could stop unrelated dev servers) was flagged; processes are now stopped by their own PID only |
| API client | Wrote the API client, token store and 45 unit tests with a fake fetch | Ran the real client from Node against a live seeded API (wrong password, 403, bad token, 409, 400, server down) to check the fakes matched reality; 6 mutations caught (one first attempt was invalid: it failed with a ReferenceError, so I redid it); the typecheck caught a variable shadowing the client that `vite build` alone let through; corrected DESIGN §2, which still named MUI |
| Frontend | TODO | TODO |
| Auth and routing | Wrote the session state machine, login page, layout, route guards, the redirect check and 42 more unit tests (87 total); ran 16 mutations (all caught; one hung the run, so I added a test timeout) and a live browser check against a seeded API, which showed logout kept `?next=` (fixed) | _To fill in after review_ |
| Playwright setup | Wrote the Playwright config, env helpers (with unit tests), fixtures and 15 end-to-end tests; ran them against a freshly seeded local API and UI (15/15, then 3 runs in a row 45/45); checked the JSON report, failure exit codes and that no password appears in logs or the bundle; ran 6 mutations of the app (all caught). A repeat run hit the login rate limit (429), which is now documented; I also removed a meaningless assertion I had first written | _To fill in after review_ |
| Warehouse map | Chose TanStack Query for polling and wrote the map parsing/layout, map page and styles, 11 unit tests and 9 Playwright tests (incl. a load from another session, a failed refresh, other floor sizes, a phone); ran them twice in a row against a seeded API (24/24); 11 mutations all caught. Looking at screenshots showed state words cut off on a phone even though the tests passed, so I fixed the layout and added a test that catches visual truncation | _To fill in after review_ |
| Pallet details | Wrote the selection logic, the details drawer, URL handling, 8 unit tests and 6 Playwright tests; ran the suite twice (30/30) and 11 mutations. Tests and screenshots exposed an unnamed close button and a full-screen panel on phones (fixed); two mutations first survived because my tests were too weak (tightened). I also wrongly diagnosed a "fast Escape" race in the app; it was the test pressing Escape too early, so I reverted that app change and fixed the test | _To fill in after review_ |
| Load and unload | Wrote the load dialog, unload confirmation, form rules and error placement, 11 unit and 11 Playwright tests (incl. a stale map with a real 409); ran the suite twice (41/41) and 12 mutations. Found and fixed a leftover 8.2 bug (stale "seen" pallet after closing); found that one test caught its mutant only by timing luck (1 in 4) and made it deterministic; corrected the README, since a full run now needs the raised login limit | _To fill in after review_ |
| Two-browser test | Wrote a test with two browser contexts (technician loads/unloads through the UI, auditor's map follows within 5 s) and refactored the sign-in helper; ran it 3× (pass), with polling slowed to 10 s 3× (fail), and the full suite twice (42/42) | _To fill in after review_ |
| Shuttle page | Wrote the shuttle parsing, page, 6 unit and 7 Playwright tests; ran the suite twice (49/49) and 7 mutations (all caught). The tests showed the battery bar had no accessible name (label on the wrong element), which I fixed; I also simplified a convoluted locator I had written | _To fill in after review_ |
| Dashboard | Chose Mantine Charts, wrote the dashboard parsing, page, 6 unit and 6 Playwright tests; ran the suite twice (55/55) and 9 mutations (all caught). Screenshots showed two phone layout problems (fixed); two of my first phone checks couldn't detect them, so I rewrote them and confirmed they fail on the old layout. Split the chart code off after the build warned about bundle size | _To fill in after review_ |
| User admin page | Wrote the users page, both dialogs, the user logic, 23 unit and 10 Playwright tests; moved the shared error placement out of the load form. My first test run had 7 failures, all in my test code (wrong locators). I noticed the own-password test couldn't detect the current password not being sent, so I made it do a real change on a throwaway admin. 13 mutations, all caught; full suite twice (65/65) | _To fill in after review_ |
| Production settings (API) | Checked current free hosting tiers; added the opt-in HTTPS-proxy settings with 5 tests (including Django's `check --deploy`); ran 6 mutations (all caught) and a local gunicorn run in production mode | _To fill in after review_ |
| Visual redesign | Restyled every page to match the design screenshots you gave me (theme, shared components, sidebar, cards, map). The behaviour and every test ID are unchanged. My screenshots showed two phone layout problems (cut-off state words and status pills), which I fixed. I added a clip check and confirmed it fails on the broken layout | _To fill in after review_ |
| Security review: login rate limit | In an adversarial review, found and reproduced that the login rate limit could be bypassed with a spoofed `X-Forwarded-For` header. I wrote a regression test that failed first, then set `NUM_PROXIES` (0 locally, 1 behind the HTTPS proxy, invalid values refused) with 6 settings tests and 6 throttle tests. Full suite 557 OK; re-ran the attack against a throwaway database in both modes | _To fill in after review_ |
| Security review: admin site | Reproduced that the Django admin login had no attempt limit. You chose to turn the admin site off unless enabled; I added `DJANGO_ADMIN_ENABLED` (default = debug) with 7 tests. They failed first, and I made two of them stricter after noticing a missing setting would have passed them. Full suite 564 OK, `check --deploy` clean; 10 admin URL variants and 10 login attempts all 404 with it off | _To fill in after review_ |
| Security review: request size | Reproduced that DRF bypasses Django's body size check (it never calls `request.body`), and confirmed it in both libraries' source. Added a middleware that refuses bodies over 64 KB with 413, with 12 tests (7 failed first). The boundary test caught my own wrong message ("at most 0 KB"), which I fixed. Full suite 576 OK; attacked a real gunicorn server with oversized, chunked and understated-length bodies | _To fill in after review_ |
| Security review: shared rate-limit counters | Measured on real gunicorn that 3 workers allowed 60 attempts instead of 20, and that a restart reset the count. Moved the counters to Django's database cache, created by a migration so `migrate` stays the only setup step. 5 tests, including two real processes sharing one database; all failed first. 581 OK on SQLite and on Postgres. I also measured and documented a small overshoot under parallel bursts | _To fill in after review_ |
| Security review: login renewal | Found while documenting #4 that a re-login didn't renew the token (5-minute sessions possible) and confirmed it. Fixed with TDD; one of my tests couldn't fail at first and I rewrote it. Reviewing my own fix, I found a logout race that caused a 500, reproduced it with a test, and fixed it. 588 OK; stress test on real gunicorn + Postgres with no errors | _To fill in after review_ |
| Tests | TODO | TODO |
| Deployment | TODO | TODO |

## How outputs were checked

TODO — e.g.:

- running migrations and the seed command on a fresh SQLite file, twice, to confirm idempotency
- manual API calls per role to confirm 401/403 responses
- running the Playwright suite
- reading generated code module by module before accepting it

## Concrete corrections

TODO — list specific cases where AI output was wrong or changed, and how you found them.

## Remaining uncertainty

TODO

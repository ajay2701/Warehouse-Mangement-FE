# Design

> **Status:** planned design, written before implementation. It is updated to match the code as each part is built; anything not yet implemented is marked **(planned)**.

## 1. Interpretation of the brief

- The floor is a 5×5 grid: columns A–E, rows 1–5. The grid size is **stored as data, not hardcoded**, so adding a row or column needs no code change (see §3 and §9).
- **A1 is the transfer point.** It is never a storage location and never holds stock.
- Every other location is storage and holds at most one pallet. That is 24 for the default grid, but the code always counts storage locations rather than assuming 24.
- **Load** means a pallet is palletized at A1 and then moved by the shuttle to a chosen free storage location. In the app this is one atomic operation.
- **Unload** means the shuttle returns a storage location's pallet to A1, where it leaves warehouse stock. There is no separate "clear A1" step.
- There is a single shuttle with an identifier, a status and a battery %, all stored in the database and read-only in the UI.

## 2. Architecture

```
React + TS (Vite, Mantine)  ──HTTPS/JSON + token──▶  Django REST Framework  ──▶  SQLite (local) / Postgres (hosted)
```

- **Map updates:** the UI polls `GET /api/locations/` every 3 s while the tab is visible (TanStack Query), so changes from other sessions show up within 5 s with room for the request itself. Polling pauses in a hidden tab and resumes on focus or reconnect. If a refresh fails, the last map stays with a warning saying how old it is, rather than an error page or an old map shown as current. Network and 5xx failures are retried twice; 4xx answers aren't, since asking again won't change them. On logout the whole cache is cleared, so the next person to log in on that browser never sees the previous user's data.
- **Map display:** an HTML table, so rows and columns have real headers for screen readers. The size comes from the API's `rows`/`columns` and each cell is placed by its own row and column; a location out of use leaves a "Not in use" gap. Every cell shows its code and its state as a word (Free / Occupied / Transfer), so colour is never the only signal. A1 has its own colour (blue) and a dashed border. On phones the state word gets a smaller size and the pallet number is hidden (it's in the details).
- **Cell details:** every cell is a button (Tab, Enter/Space). Selecting one opens a panel from the right (from the bottom on phones, leaving the map visible), which traps focus, closes on Escape and returns focus to the cell. The selected cell is in the URL (`?cell=B2`), so a link opens it and Back closes it. The details come from the polled map itself (the API includes the pallet in each cell), so there's no extra request and they stay current. If another session unloads the pallet, or replaces it, while the panel is open, the panel says so instead of quietly showing different data. Free cells and A1 explain what they are; an unknown code in the link says there is no such location.
- **Shuttle page (all roles):** one card per shuttle the API returns (the brief has one; a second needs no UI change), read-only. Status uses the API's own label (`status_label`), so a status added later still reads correctly; known statuses get a colour, unknown ones grey. Battery is a number, a word (Low under 20 %, Medium under 50 %, Good otherwise: a display choice, the brief sets no thresholds) and a labelled progress bar. It refreshes every 10 s: nothing in the app changes these values, so faster polling would be wasted.
- **Authentication:** DRF token auth. The UI sends `Authorization: Token <key>`.
  - **Expiry:** tokens expire after `TOKEN_TTL_HOURS` (default 12), and an expired token is deleted on use. Each successful login renews the token in place (same key), so a login always gives a full `TOKEN_TTL_HOURS` and the user's other devices keep working; an expired one is replaced by a new key instead. Only a correct password renews it: using the token never extends it, so a stolen token still dies on time.
  - **One token per user:** it is shared across that user's devices, so logout ends the session everywhere.
  - **Login is rate-limited per IP** (`LOGIN_THROTTLE_RATE`). The client IP is the connection's address, or the entry the host's proxy added to `X-Forwarded-For` (`DJANGO_NUM_PROXIES`), never a value the client chooses. The counters live in the database cache, shared by every gunicorn worker and kept across restarts (an in-memory cache would give each worker its own count). DRF reads and then writes the counter, so a burst of simultaneous attempts can slightly overshoot the limit (measured: 24 of 60 parallel attempts with a limit of 20).
  - **One generic error** ("Invalid username or password.", 401) for an unknown user, a wrong password or a deactivated account, so the response never reveals which usernames exist.
  - **No session auth on the API,** so there is no CSRF handling.
  - **Secure by default:** every API view requires authentication unless it opts out.
- Business rules live in an API service layer, not in views or the UI.
- **UI → API:** every request goes through one client ([src/api/client.ts](src/api/client.ts)):
  - It joins paths onto the configured API URL, sends JSON and attaches the token.
  - **The token goes only to our API:** absolute URLs (the movement log's `next` links) are accepted only if they start with the API base URL.
  - **Every failure is one `ApiError`** with `status`, `code`, `field` and per-field messages, taken from the API's error shape. Network failure, timeout (90 s, generous for free-tier cold starts) and non-JSON replies (e.g. a proxy's 502 page) get readable messages too. A cancelled request is not shown as an error.
  - **401 ⇒ logged out:** the client clears the token and the app returns to login. Except on the login request itself, where 401 means a wrong password. 403 never logs out; it means "not allowed".
- **Token storage:** `localStorage` (with the API's `expires_at`), so a reload keeps the session; an expired token is dropped without a request. Trade-off: page scripts could read it (XSS). This is mitigated by React escaping all text (the app renders no raw HTML) and by tokens expiring; an httpOnly cookie would need session/CSRF handling on the API, which this design avoids. If storage is blocked, the session lives in memory for the tab.
- **Session in the UI** ([src/auth/session.ts](src/auth/session.ts)): one small state machine follows the token store, so every way a session ends leads back to the login page: a 401 on any request, a token revoked while the tab was closed, or a logout in another tab (the browser's `storage` event).
  - **Server down at startup keeps the token:** the UI shows "Can't reach the server" with *Try again*, instead of logging the user out.
  - **Logout ends the session locally first,** then tells the API to delete the token, so a slow or failed request can't leave a usable token behind.
  - **Late answers are ignored:** a slow startup check can't overwrite a login or logout that happened meanwhile.
- **Look:** one theme ([src/theme.ts](src/theme.ts)) and a few shared pieces ([src/components/ui.tsx](src/components/ui.tsx)): a grey frame with the menu on the left and the user and Log out at its foot, each page in a white rounded panel, black primary buttons, statuses as a pill with a dot and a word. Colour is never the only signal: every map cell, status and battery level also says its state in words, and on a phone those words are kept whole (the pallet number and avatar give way first; tested). On phones the menu folds behind a button in a top bar.
- **Routing:** React Router. Logged-out users are sent to `/login?next=<page>` and brought back after logging in. `next` must be a path inside the app; absolute URLs, `//host` and similar are refused, so the login page can't be used to forward people to another site (open redirect). An explicit logout goes to plain `/login`.

## 3. Database architecture

Two Django apps own the tables. `accounts` holds users and auth. `warehouse` holds warehouses, locations, pallets, movements and shuttles. DRF's `authtoken` app adds the token table.

### Entity relationships

```mermaid
erDiagram
    WAREHOUSE ||--|{ LOCATION : contains
    WAREHOUSE ||--o{ SHUTTLE : operates
    USER ||--o| TOKEN : "has (when logged in)"
    USER ||--o{ STOCK_MOVEMENT : performs
    LOCATION ||--o{ PALLET : "holds (at most one in stock)"
    PALLET ||--|{ STOCK_MOVEMENT : "1 LOAD, then 0..1 UNLOAD"
```

**Design principle: no hardcoded dimensions or capacity.**

- Grid size, location codes and storage capacity all come from the database.
- The brief's 5×5 floor is simply the seeded default: one warehouse with 5 rows, 5 columns and A1 as the transfer point.

### Tables

**`accounts_user`** extends Django's `AbstractUser`, so it inherits username, password hash, is_active, last_login and date_joined.

| Field | Type | Rules |
|---|---|---|
| `role` | varchar(20) | `admin` / `auditor` / `technician`. Defaults to `auditor`, the least privilege |

- `role` is the single source of truth for app permissions.
- `is_superuser` / `is_staff` only control access to Django's built-in admin site. That site is routed only when `DJANGO_ADMIN_ENABLED` is on (default: only with `DJANGO_DEBUG`), because its login has no attempt limit and its user pages skip the API's user rules.
- "Remove access" sets `is_active = false` and deletes the user's token. Users are never deleted, so their movement history stays intact.

**`authtoken_token`** (DRF): `key` (PK) and `user_id` (one-to-one). Logout or deactivation deletes the row.

**`warehouse_warehouse`**: the floor definition. There is one row today, but the table allows more.

| Field | Type | Rules |
|---|---|---|
| `name` | varchar(100) | Unique |
| `rows` | positive int | ≥ 1 |
| `columns` | positive int | ≥ 1 |
| `created_at` | datetime | Auto |

**`warehouse_location`**: one row is **one active period of a grid cell**. This mirrors the pallet design. If a retired cell is added back, it gets a new row, and the old row keeps its exact history. Seeded as 25 cells (A1–E5) for the default warehouse.

| Field | Type | Rules |
|---|---|---|
| `warehouse_id` | FK → warehouse, `PROTECT` | |
| `row` | positive int | ≥ 1 |
| `column` | positive int | ≥ 1. Column 1 = `A`, 26 = `Z`, 27 = `AA` (spreadsheet-style), so it never runs out of letters |
| `code` | varchar(16) | Label + row, e.g. `B3`, `AA12`. Always derived from row and column on save; stored for fast lookup |
| `is_transfer_point` | bool | True for A1 |
| `active_from` | datetime | When the cell became usable storage |
| `retired_at` | datetime, nullable | Set when the grid shrinks. Null means active |

Location constraints:

- (`warehouse`, `row`, `column`) is unique **among active cells** (`WHERE retired_at IS NULL`).
- (`warehouse`, `code`) is unique among active cells.
- At most one transfer point per warehouse. This is a partial unique constraint on `warehouse` where `is_transfer_point = true`.
- The transfer point can never be retired (check constraint).
- `retired_at ≥ active_from` (check constraint).
- `row` and `column` are ≥ 1 (check constraints).

**Changing the grid:**

- **Growing:** update `rows` / `columns` and create the new cells, with `active_from` set to now.
- **Shrinking:** only cells that are **empty** can be removed. They are retired (`retired_at` = now), not deleted, so their pallets and movements keep a valid reference. Shrinking past the transfer point is refused.

This is done in `warehouse/services/grid.py` (`create_warehouse`, `resize_warehouse`, `storage_capacity`). The warehouse row is locked during a resize. There is no UI for it yet (see §10).

**`warehouse_pallet`**: one row is **one stay of a pallet in the warehouse**. Reloading the same pallet number later creates a new row, so history is never overwritten.

| Field | Type | Rules |
|---|---|---|
| `pallet_number` | varchar(50) | Required |
| `barcode` | varchar(64) | Required |
| `product_name` | varchar(200) | Required |
| `quantity` | positive int | ≥ 1 (check constraint). No artificial upper limit |
| `status` | varchar(10) | `IN_STOCK` / `UNLOADED` |
| `location_id` | FK → location, `PROTECT`, required | The storage location of this stay. **Kept after unload**, so history can still tell which warehouse and cell it was in |
| `loaded_at` | datetime | Indexed |
| `unloaded_at` | datetime, nullable | Indexed |

Pallet constraints, enforced by the database:

- **Unique `location`** where `status = IN_STOCK`. A location holds at most one pallet.
- **Unique `LOWER(pallet_number)`** where `status = IN_STOCK`. This is case-insensitive: `PAL-1` and `pal-1` are the same pallet.
- **Unique `LOWER(barcode)`** where `status = IN_STOCK`.
- **Check:** `IN_STOCK` ⇔ `unloaded_at IS NULL`. This makes half-unloaded rows impossible.
- **Check:** `unloaded_at ≥ loaded_at`.
- **Check:** quantity ≥ 1. Pallet number, barcode and product name are not blank. Status is one of the allowed values.

Rules that depend on another table cannot be check constraints, so the service layer enforces them inside the same transaction:

- never load into the transfer point
- never load into a retired location

Pallet numbers and barcodes are unique **globally** among in-stock pallets, not per warehouse, because a physical pallet can only be in one place at a time.

**`warehouse_stockmovement`**: an append-only audit log.

| Field | Type | Rules |
|---|---|---|
| `movement_type` | varchar(10) | `LOAD` (A1 → location) / `UNLOAD` (location → A1) |
| `pallet_id` | FK → pallet, `PROTECT` | The location is the pallet's location, which is fixed for a stay, so it isn't duplicated here. The other end of every move is the transfer point |
| `performed_by_id` | FK → user, `PROTECT` | |
| `created_at` | datetime | Indexed |

Movement rules:

- (`pallet`, `movement_type`) is unique, so a pallet has exactly one LOAD and at most one UNLOAD.
- `movement_type` is checked against the allowed values.
- **Append-only:** updates and deletes raise `AppendOnlyError`. This covers single rows and bulk queryset `update()` / `delete()`. The admin site is read-only.
- Limitation: raw SQL could still modify rows. A DB trigger or revoked privileges would close that gap in production.
- Who loaded or unloaded a pallet is stored only here, not duplicated on `pallet`.

**`warehouse_shuttle`**: one row is seeded, as the brief describes one shuttle. The table supports several per warehouse.

| Field | Type | Rules |
|---|---|---|
| `warehouse_id` | FK → warehouse, `PROTECT` | |
| `identifier` | varchar(20) | Unique (case-insensitive), not blank, e.g. `SH-01` |
| `status` | varchar(10) | `IDLE` (default) / `BUSY` / `CHARGING` / `OFFLINE` / `ERROR` (check constraint) |
| `battery_percent` | smallint | 0–100 (check constraint) |
| `updated_at` | datetime | Auto |

### Why there is no history/snapshot table

Daily occupancy is **computed from `pallet.loaded_at` / `unloaded_at`** rather than stored separately (see §6). The pallet table is then the single source of truth: history and the live map can never disagree, and there is no sync logic to get wrong. The cost is a few indexed `COUNT` queries per dashboard load. For how this changes at large scale, see §9.

### Delete behaviour

- Foreign keys use `PROTECT`, so a referenced user, location or pallet cannot be deleted.
- Access removal is a soft deactivation and unload is a status change, so nothing is ever hard-deleted in normal use.

## 4. Permissions

| Capability | Admin | Auditor | Technician |
|---|---|---|---|
| View map, pallet details, shuttle | ✅ | ✅ | ✅ |
| Load / unload | ✅ | ❌ | ✅ |
| Auditor dashboard | ✅ | ✅ | ❌ |
| Movement (audit) log | ✅ | ✅ | ❌ |
| User administration | ✅ | ❌ | ❌ |

The brief doesn't mention a movement log. It is treated as part of the dashboard's "pallet and warehouse information for inspection", so it has the same access as the dashboard. It uses cursor pagination, so pages stay stable while new movements arrive.

These rules are enforced by DRF permission classes on the API (`CanOperateStock`, `CanViewDashboard`, `CanManageUsers` in `accounts/permissions.py`). Each asks a capability property on the User model rather than comparing role names, so the role-to-feature mapping lives in one place, and anything unexpected is denied. The UI also hides or disables actions to match, from the same capability flags the API returns with the user (`/api/auth/me/`), never from role names. One page list ([src/navigation.ts](src/navigation.ts)) drives both the menu and the route guards, so a page can't be hidden in one and reachable in the other; opening a page without the capability shows "Not available for your role". This is convenience, not protection: the API refuses the request regardless. A forbidden request returns **403**, and a request without authentication returns **401**.

## 5. Validation and failure handling

- **Destination:** must be an existing storage location. A1 is rejected.
- **Occupied destination:** rejected with **409**.
- **Concurrent loads:** two layers. (1) The load locks the destination row (`select_for_update`) inside `transaction.atomic`, so a second load into the same cell waits, then sees it occupied. (2) Partial unique indexes on location, `LOWER(pallet_number)` and `LOWER(barcode)` reject whatever slips past the checks (e.g. the same barcode into two different cells, where the locks don't overlap). The resulting `IntegrityError` is caught in a savepoint and turned back into the same 409 by re-running the checks; an unexplained one is re-raised. Verified with real threaded races on Postgres (SQLite has no row locks, so those tests skip there).
- **Pallet number and barcode:** required, trimmed, length-limited, and unique among in-stock pallets. Reusing them after unload is allowed.
- **Quantity:** a whole number from 1 to 2,147,483,647, the largest value every supported database can store (SQLite alone would allow more; the limit is kept portable). No business cap.
- **Unload:** targets a pallet **by id**, not by cell code, so a stale click can't remove a different pallet that has since been loaded into the same cell. Unknown id → not found; already unloaded → **409**. The row is kept (status, `unloaded_at`, original location) and an UNLOAD movement is appended.
- **Concurrent unloads:** the pallet row is locked, so a second unload waits, then sees it already unloaded (409). Backstop: `UNIQUE(pallet, movement_type)` allows only one UNLOAD row; if that fires, the whole unload rolls back as the same 409.
- **Error shape:** 400/404/409 return `{detail, code, field, errors}`: `detail` is the message to show, `code` a stable id (`occupied`, `duplicate`, `transfer_point`, …), `errors` maps inputs to messages. 401/403 come from DRF with only `detail`. Input serializers check only shape and JSON types (e.g. `"5"` → 5); every business rule and its message is defined once, in the service layer.
- **Request size:** a request whose body is over 64 KB (`DATA_UPLOAD_MAX_MEMORY_SIZE`) is refused with **413** in the same error shape, before authentication, the login rate limit or JSON parsing run (`config/middleware.py`). Django checks that limit only for `request.body`, which DRF doesn't use, so without this check even the login endpoint would read a body of any size. The largest real request is under 2 KB.
- **Stale UI:** if a user acts on an out-of-date map, the API rejects the request (409, e.g. "Location B2 is already occupied"), the UI shows that message on the field it's about and refreshes the map at once. The load form also watches the polled map: if the chosen destination is taken while the form is open, the field says so before anything is sent.
- **Load and unload in the UI:** the browser checks only what it can know for sure (every field filled in, quantity a whole number from 1, destination free on the current map). Length limits, the largest quantity and duplicate pallet numbers or barcodes are decided by the API alone, so those rules exist in one place; its message is shown on the field it names. Unloading asks for confirmation first. Neither request is retried automatically: a repeated POST could load twice. If the connection fails mid-request, the form says the map has been refreshed and asks the user to check whether the pallet was loaded before trying again (a repeat would be refused as a duplicate pallet number anyway). After every load or unload, successful or not, the map is refreshed immediately rather than at the next poll. Roles without `operate_stock` don't see Load or Unload, and the API answers 403 regardless.
- **User admin:**
  - Passwords are checked by Django's password validators (`AUTH_PASSWORD_VALIDATORS`: length, common, all-numeric, similar to the username), and every failure is reported at once.
  - Only `username`, `password` and `role` can be set when creating a user; fields like `is_superuser` are ignored. The role must be given explicitly.
  - An admin cannot deactivate themselves or remove their own admin role, so the system can't be left without an admin. This also holds when two admins act at once: the change locks the actor's and the target's rows (in id order, so no deadlock) and re-reads the actor, so in "A demotes B while B demotes A" the second one finds it is no longer an admin and is refused. Tested with real threads on Postgres.
  - **Deactivate** ("remove access") sets `is_active = false` and deletes the user's tokens, so their next request is a 401 and they can't log in. The row and their movement history stay; users are never deleted (`performed_by` is `PROTECT`). Reactivating needs a fresh login.
  - **Password reset** (`POST /api/users/<id>/password/`): validated against the target user (so "too similar to the username" uses *their* name), all failures listed, then every token of that user is deleted, so all their devices must log in with the new password. An admin changing **their own** password must also give `current_password` (checked before the new password's strength), so a stolen token alone can't take over the account; resetting someone else's can't require theirs. Allowed on inactive users (it doesn't reactivate them).
  - **Role changes** take effect on the user's very next request with the same token, because permissions are read from the database on every request. Demoting an admin also clears Django's `is_staff`/`is_superuser`, so the role stays the single source of truth for access (including the Django admin site).
  - **On screen** (`/users`, admins only): one card per user (inactive ones too, marked Deactivated) with the role as a select that saves on change, last login, and the actions allowed on that user. Your own card is marked You, its role is locked and it has no Deactivate (the API refuses both anyway). Deactivate asks for confirmation and says what happens; the other actions are easy to undo, so they don't ask. Add user asks for username, role (no default: the admin chooses) and the password twice. The browser checks only that inputs are filled in and the two passwords match; username rules, strength and duplicates are the API's, shown on the input it names (every failed password rule at once). Changing your own password asks for the current one, then logs this browser out, since the API has ended all your sessions. The role list offers Admin too, so a second admin can be made (the brief names auditor and technician; the API allows all three). The list isn't polled; it refreshes after every change and when the tab gets focus again.
  - Usernames are unique **ignoring case** (`tech` and `Tech` can't both exist), enforced by a `UNIQUE(LOWER(username))` constraint as well as a pre-check. A simultaneous duplicate is reported like a normal one, not as a 500.

## 6. Auditor dashboard and history

- **Capacity:** the number of active, non-transfer-point locations. That is 24 for the default grid, and it is always computed, never hardcoded.
- **Current counts:** occupied = in-stock pallets, and free = capacity − occupied.
- **Daily value:** for each of the past 7 days (today included), measured at **end of day** (23:59:59 in the server's `TIME_ZONE`):
  - **Occupied** = pallets with `loaded_at ≤ end of day` that were not unloaded by then (`unloaded_at` is null or later than end of day).
  - **Capacity that day** = storage locations with `active_from ≤ end of day` and not retired by then.
  - **Free** = capacity that day − occupied.

  If a row is added mid-week, earlier days still show the old capacity.
- **Today's point:** "end of day" is effectively *now*, so today's value always equals the live map.
- **Same-day pallets:** a pallet loaded and unloaded on the same day does not count for that day.
- **Exact boundaries:** loaded at 23:59:59.999999 → counts that day; loaded at 00:00 → counts from that day on; unloaded exactly at 23:59:59.999999 → no longer counted that day. Days follow `TIME_ZONE`, including DST changes (a 25-hour day is neither skipped nor double-counted).
- **How it is computed:** two SQL queries in total, whatever the window: one aggregate over pallets and one over locations, each with a `COUNT(*) FILTER (WHERE …)` per day. The rules are the same as `Pallet.objects.present_at()` and `Location.objects.active()`, and a test cross-checks every day against those methods so they can't drift apart.
- **Response:** `current`, `history`, `activity` (loads/unloads since the window's first local midnight), `pallets` (the current stock table: location, number, barcode, product, quantity, loaded at/by) and `time_zone`. `?days=` (1–90, default 7) changes the window.
- **Seed history:** the seed command creates sample pallets with fixed `loaded_at` / `unloaded_at` timestamps over the past 7 days, relative to the seed date, using a fixed pattern so the output is reproducible. Some of those pallets are still in stock, and they form the current map. History and current state therefore come from the same rows.
- **On screen:** five counts (storage locations, occupied with % full, free, loads and unloads in the window), then the chart: one stacked bar per day, red occupied under green free, so each bar's full height is that day's capacity. Under the chart, the definition above in plain words, and a table with the same numbers per day (the chart is hidden from screen readers; the table is what they read, and what anyone can check exactly). Last, the pallets in stock with a search over location, pallet number, barcode, product and who loaded it. The page refreshes every 10 s. Dates are the warehouse's calendar dates, shown without any time-zone shift (a browser west of UTC would otherwise show "2026-11-28" as the 27th). The chart library is loaded only when the dashboard is opened, so technicians never download it.

## 7. Seeding and setup

`python manage.py seed_demo` is idempotent and non-destructive (details and the per-item table are in the API README).

- **Warehouse, shuttle:** created only if missing; an existing one is never resized, reset or overwritten.
- **Demo users:** read from the six `EVAL_*` variables, all required and checked before any write. Existing users (matched ignoring case) get their role, active flag, exact username and password restored; a changed password revokes their tokens, as a reset does.
- **Sample history:** a fixed plan of 10 pallets loaded and unloaded at local clock times on the previous six days, run through the real `load_pallet` / `unload_pallet` services with back-dated times. So the sample obeys every business rule, and it is ordinary data: real pallets with real LOAD/UNLOAD movements, not a separate chart table.
- **How the history relates to the current state:** the pallets still in stock at the end of the plan (6 of them) *are* the current stock on the map, and today's chart point is measured at "now", so the last point always equals the live map. Occupied at the end of each day, oldest first: **2, 4, 5, 5, 7, 6, 6** (capacity 24). One pallet is loaded and unloaded on the same day and so is never counted, which shows the end-of-day rule.
- **Reproducible:** days are counted from today in `TIME_ZONE`, and times avoid 00:00–03:59 (so a daylight-saving change can't skip or repeat them). The chart has the same shape whatever time of day or time zone the seed runs in; tests cover just after and before midnight, local dates ahead of and behind UTC, and a DST week.
- **Never mixed with real data:** the history is added only to a warehouse with no pallets at all. The trade-off: the sample is relative to the day it was seeded, so as days pass (on the hosted demo, say) it moves out of the seven-day window and the chart shows only what has happened since. Nothing re-creates it automatically, by design: that would mean deleting or rewriting real records.
- **No destructive reset** is offered (6.2 was optional and is not needed for the evaluation).

## 8. Trade-offs

- **Polling instead of WebSockets:** simpler, and meets the 5-second requirement. The cost is some extra requests.
- **Token auth instead of JWT:** easy to revoke on deactivation and simple to explain. The cost is a DB lookup per request.
- **One token per user, shared by their devices:** simple to revoke (deactivation, password reset and logout each delete one row), and DRF's built-in token table allows only one per user. The cost: logging out on one device ends the session on every device, and a single device can't be signed out on its own. The Playwright suite runs tests one at a time for the same reason. Separate tokens per device would need our own token table (several rows per user) and a "sign out everywhere" action; not needed for this brief.
- **Instant operations:** there is no shuttle queue or state machine, as the brief allows.

## 9. Flexibility and scaling

### Changing the floor (more rows or columns)

- Dimensions live in `warehouse.rows` / `warehouse.columns`, and cells are rows in `location`.
- Codes are generated as spreadsheet-style labels (A…Z, AA…) plus the row number, so any size works.
- The API returns the grid dimensions together with the cells; the UI draws exactly that many rows and columns and places each cell by its position, so it never assumes 5×5 (end-to-end tests serve it a 4×9 floor with a gap and a 12×30 floor).
- Large grids scroll sideways inside the map on a phone; the page itself doesn't.
- Capacity is always counted, and history uses each cell's `active_from` / `retired_at`, so past charts stay correct after a resize.

### Scaling the system

What changes as the system grows:

| Pressure | Today (small) | At scale |
|---|---|---|
| **Concurrent writes** | `transaction.atomic` + `select_for_update` on the **one target location**, so loads to different cells never block each other. Partial unique constraints are the final guard | Same design. Use Postgres; SQLite allows only one writer at a time |
| **Many clients polling the map** | Full map every ~3 s | Return an `ETag` / version number so unchanged maps answer `304`. Or push changes over WebSockets / Server-Sent Events. Cache the map for about 1 s |
| **Large grids (thousands of cells)** | One `GET` for the whole map | Return compact cells only (code, state). Fetch pallet details on demand. Paginate or window by row range |
| **Movement log growth** | Indexed on `created_at`, paginated API | Partition or archive by month. Use keyset (cursor) pagination instead of offset |
| **Dashboard history** | `COUNT` queries over indexed timestamps | Add a `daily_occupancy` table filled by a nightly job, used only as a cache. Pallets stay the source of truth |
| **API servers** | One instance | The API is stateless (token in a header, state in the DB), so add instances behind a load balancer. Cache token lookups if needed |
| **Multiple warehouses** | One seeded warehouse | Already modelled. Add `warehouse_id` to API filters and user–warehouse access rules |
| **Multiple shuttles** | One seeded shuttle | Already modelled. Add a job queue and shuttle assignment |

## 10. Deferred work

- An API and UI for resizing the grid. The data model and service support it; there is no screen yet.
- Shuttle simulation and job queueing.
- Push updates (WebSockets / SSE) instead of polling.
- Separate tokens per device, with a "sign out everywhere" action (see §8).
- An atomic login-attempt counter: under a parallel burst the rate limit can let a few extra attempts through, because DRF reads and then writes the counter.
- Automated backups of the hosted SQLite file, or a managed Postgres database.
- Pagination for the user list.

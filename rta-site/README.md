# RTA patient database

Single-page registry for the road-traffic-accident study in Chattogram. The UI is
plain HTML/CSS/JS. A small Vercel function (`api/records.js`) proxies NocoDB so the
NocoDB URL, table ID, and token never reach the browser.

## Deploy

- Vercel **Root Directory**: `rta-site`
- Environment variables (Production, Preview, Development):
  - `NOCODB_URL`
  - `NOCODB_TOKEN`
  - `NOCODB_TABLE_ID`
  - `APP_PASSWORD`
- The NocoDB table needs an `Id` field plus one column for every key in the `S`
  array in `index.html` (69 fields) and every `*_other` column listed below.
  `CreatedAt` is used by the CSV export.

## How the app works

- **Sign in** — on first open online (or after a wrong password) a dialog asks
  for the access password. It is sent as the `x-app-password` header and
  remembered in `localStorage` on that device only. The NocoDB token and table
  ID stay on the server. If you are offline, you can skip signing in and still
  enter or edit patients; they upload after you sign in and reconnect.
- **Current patients** — the page loads all records from `/api/records`
  (`GET ?limit=100&offset=…&sort=Id`, paged 100 at a time) and keeps a cached
  copy on the device (IndexedDB, falling back to `localStorage`). Search filters
  by Study ID or Accident ID. When offline or when the server is unreachable,
  the cached copy is shown and new/edited/deleted patients are queued on the
  device (`local` / `edited` badges mark unsynced rows).
- **Add / Edit** — the form is generated from the `S` definition in
  `index.html`. Saves are written to the on-device store first and then pushed
  to NocoDB: new records send `POST /api/records`, edits send `PATCH
  /api/records` with `{ Id, …fields }`, and deletes send `DELETE`. Study ID
  must be unique (checked against the cached list, case-insensitive).
- **Offline & sync** — the header shows connection status (`Online`, `Offline`,
  `Server unreachable`, `N to sync`) with a **Sync now** button, and a banner
  explains that changes are safe on the device. Pending creates/updates/deletes
  are queued and retried automatically when the connection returns (or when the
  page becomes visible again), backing off from 15s to 2 minutes. The access
  password is only needed to sync with NocoDB, so patients can be entered before
  signing in while offline.
- **Auto-filled fields** — `day_of_week` follows `accident_date`;
  `minutes_to_hospital` is calculated from the accident and arrival date/time
  (whole days when both dates are present, otherwise within 24 hours); `iss` is
  calculated from the six AIS region values and is read-only (any AIS 6 gives 75,
  otherwise the sum of the squares of the three highest regions).
- **Conditional fields** — vehicle 1/2/3 appear according to `n_vehicles`;
  district → upazila → thana (CMP) cascade for both residence and accident
  location, with "Other / not listed…" free-text fallback; options named
  Other/Others reveal a free-text box saved as `<key>_other`. Choosing **Brought
  dead** as the condition on arrival disables and clears the pre-hospital,
  injury-severity, and outcome sections (except cause of death) and the
  `incident_time` field.
- **Theme** — the header selector switches between Auto (system), Light, Dark,
  Blue, and Green palettes and remembers the choice in `localStorage`.
- **View** — shows the record grouped by form section; `0` values are shown.
  **Delete** removes the record from NocoDB after confirmation (or queues the
  delete while offline).
- **Export CSV** — builds a UTF-8 CSV (with BOM) of the loaded records, including
  `*_other` columns, `CreatedAt`, and a `sync_status` column (`synced`, `local`,
  or `edited`). Values that a spreadsheet could interpret as formulas are
  neutralised with a leading `'`.
- **Offline shell** — `sw.js` caches the page shell, manifest, icon, and web font
  so the page opens instantly and without a connection. Patient data and
  `/api/*` responses are never cached by the service worker; the app keeps its
  own local copy and pending queue on the device instead.

## NocoDB schema notes

Fields (69 total, six sections):

1. Identification & sociodemographic (9)
2. Accident & technical details (25)
3. Safety measures (4)
4. Pre-hospital & treatment (14)
5. Injury & severity assessment (12)
6. Management and hospital outcome (5)

Compared with the previous form, these columns were **added**:

`arrival_date`, `referred_from`, `first_stay_days`, `surgery_major`,
`surgery_minor`, `procedures`, plus the `*_other` columns
`delay_cause_other`, `surgery_major_other`, `surgery_minor_other`,
`procedures_other`.

These columns are no longer in the form (existing columns can be left in place):

`lighting`, `referred`, `referred_place`, `transfusion`, `n_surgeries`,
`hospital_stay_days`.

Notes:

- `delay_cause`, `surgery_major`, `surgery_minor`, `procedures`, `injury_types`,
  and `postop_morbidity` are multi-check fields saved as text joined by `; `.
- `shock_type` is a coded select (value `1`=Hypovolemic, `2`=Obstructive,
  `3`=Neurogenic). Older rows saved with the previous four-option list
  (`1`=Hemorrhagic, `2`=Hypovolemic, `3`=Obstructive, `4`=Neurogenic) should be
  reviewed/remapped in NocoDB.
- All other coded `c` fields store `1..n` matching their option order in `S`; the
  view and edit screens map those numbers back to labels. Plain `s` selects store
  the option text.

## `*_other` columns

`sex_other`, `occupation_other`, `location_type_other`, `road_type_other`,
`weather_other`, `road_surface_other`, `road_user_other`, `vehicle_1_other`,
`vehicle_2_other`, `vehicle_3_other`, `delay_cause_other`, `transport_other`,
`first_aid_place_other`, `first_aid_giver_other`, `surgery_major_other`,
`surgery_minor_other`, `procedures_other`, `injury_types_other`,
`disability_type_other`, `postop_morbidity_other`.

## Things to know

- Offline changes live in the browser's IndexedDB (or `localStorage` fallback)
  until they sync. Don't clear site data / browser storage on that device while
  there are pending changes; export CSV first if you need a backup.
- If NocoDB rejects a record (for example a missing column), that queued change
  stays on the device with an error message (shown in the status note) and is
  retried after 5 minutes; other queued changes continue to sync.
- When you change a precached static file (page shell, icon, manifest), bump
  `SHELL` in `sw.js` (`rta-shell-v6` → `rta-shell-v7`) so returning users pick it
  up.
- The app uses one shared password and has no per-user audit trail.
- The Study ID uniqueness check only looks at the records loaded from NocoDB; the
  server does not enforce it.
- `api/records.js` aborts a NocoDB request after 20 seconds and returns a clear
  504 instead of hanging (see `vercel.json`, `maxDuration`).

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Form, patient list, view/edit/delete, CSV export |
| `api/records.js` | Password-protected NocoDB proxy |
| `sw.js` | Service worker / app shell cache |
| `manifest.webmanifest` | Home-screen metadata |
| `icon.svg` | App icon |
| `vercel.json` | Function `maxDuration` (keeps the API from being killed mid-request) |

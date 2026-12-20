# Astro & Ham Logbook — Design Spec (v1.0, build scope)

A personal logbook for amateur astronomy and ham radio, built around a stylised 3D globe of the Earth inside a celestial sphere. The sky starts empty and fills only with what the user has observed and measured themselves. The Earth fills with pins for radio contacts.

**Purpose: skill growth.** The user works out RA/Dec and satellite orbits with their own techniques. The app records every attempt, reveals how close it was to the truth, and shows improvement over time. The app never does the measuring or orbit determination for the user.

---

## 0. Builder rules (read first, follow strictly)

1. **Build exactly what §3–§9 describe, and nothing else.** Anything in §12 *Not in v1* is out of scope: do not build, stub, scaffold, add feature flags for, or leave TODOs about it.
2. **If something is ambiguous, contradictory or impossible, stop and ask.** Do not guess or invent behaviour. If a choice is too minor to ask about, pick the simplest option and list it in the milestone summary.
3. **Do not invent library APIs.** Before using any function from a dependency, confirm it exists in the installed version (read its type definitions in `node_modules` or its bundled docs). If a library can't do what the spec needs, stop and report it.
4. **Dependencies are fixed** to the list in §2.1. Adding one needs a one-line reason in the milestone summary. Prefer a small hand-written function over a new dependency.
5. **No fake content.** No lorem ipsum, sample objects, demo QSOs or placeholder images in the app. Test fixtures live only in test folders.
6. **UI text** stays short and literal. No marketing copy, onboarding tours or tips beyond those specified.
7. **Never auto-compute the user's answer.** No plate solving, orbit determination, or filling RA/Dec from a catalogue. Reference data appears only per §7.2.
8. **Work milestone by milestone (§11).** Each milestone ends with: all tests passing, `npm run build` passing, the deploy workflow green, README and CHANGELOG updated, one commit (or PR) per milestone, then a short summary: what was built, any deviations, any defaults chosen, how to see it. Then stop and wait for review.
9. **Delivery requirements (§10) apply from Milestone 1.** The user must never need to install or configure anything to use the app.

---

## 1. Scope summary (v1)

- **Main view:** a stylised Earth inside a celestial sphere, a time control, and a red night mode.
- **Astronomy log:** observations (RA/Dec entered by the user) with photos; per-object history; a combined position estimate.
- **Reference overlay:** reveal-after-logging, a Planning mode toggle, and a skill dashboard.
- **Satellites:** user-entered state vectors drawn as orbits valid at their epoch; comparison with a TLE the user pastes; lifecycle status; an orbit-evolution view.
- **Ham log:** contacts with globe pins, ADIF import/export, and satellite downlink logs with attachments.
- **Platform:** a web app (PWA), offline, with local storage and backup/restore.

---

## 2. Technical decisions

| Area | Decision |
|---|---|
| Platform | Static web app, installable PWA, works offline. Desktop-first; usable on tablet. No backend. |
| Stack | TypeScript (strict), React, Vite. |
| 3D | Three.js via @react-three/fiber and @react-three/drei. |
| Storage | IndexedDB via Dexie. Database name `astro-ham-logbook`. Photos and attachments stored as Blobs. |
| Time | Stored in UTC as ISO 8601. Displayed in UTC, with local time on hover. |
| Angles | Stored as decimal degrees (RA 0–360, Dec −90…+90). Displayed in sexagesimal. |
| Celestial frame | Stored positions normalised to J2000. The raw input text and its equinox are kept. |
| Orbital frame | State vectors stored in J2000 Earth-centred inertial, km and km/s. |
| Style | Stylised (§4.4), with a full red night mode (§4.5). |
| Node | Node 22 LTS, pinned in `.nvmrc` and `package.json` `engines`. |

### 2.1 Dependencies (fixed list)
Runtime: `react`, `react-dom`, `three`, `@react-three/fiber`, `@react-three/drei`, `astronomy-engine`, `satellite.js`, `dexie`, `dexie-react-hooks`, `zustand`, `recharts`, `jszip`, `world-atlas`, `topojson-client`.
Build/dev: `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss` (+ its Vite integration), `vite-plugin-pwa`, `vitest`, `@playwright/test`, `eslint`, `prettier`.
Commit `package-lock.json`; install with `npm ci` in CI.

---

## 3. Core concepts

- **Site**: a place the user observes or operates from (name, lat, lon, elevation). One site can be the default.
- **Object**: something the user has logged at least once. Classes:
  - **Fixed**: stars, galaxies, nebulae, clusters. Observations are combined into an estimate.
  - **Moving**: Sun, Moon, planets. Observations form a dated track.
  - **Satellite**: Earth-orbiting objects. These have angle observations, orbit solutions, downlinks and QSOs.
  - **Transient**: meteors and unknowns. Each observation stands alone.
- **Observation**: one sighting of one object at one time from one site, with the user's RA/Dec, stated uncertainty, method, notes and photos.
- **Orbit solution**: a state vector at an epoch, derived by the user; valid at its epoch.
- **Contact (QSO)**: one ham radio contact.
- **Downlink**: one reception of a satellite's transmission, with any decoded files.

---

## 4. Main view

### 4.1 Scene
- A stylised Earth at the centre, inside a celestial sphere drawn **at infinity**: rendered behind everything, depth writes off, centred on the camera. This keeps the sky correct while satellite orbits are drawn at true scale.
- Toggleable: RA/Dec grid, celestial equator, ecliptic, Earth graticule, day/night terminator.
- The camera orbits the Earth (mouse/touch orbit, zoom, pan).

### 4.2 Frames (must be exact)
- World frame = equatorial J2000: +Z points to the north celestial pole, +X to RA 0h/Dec 0°. A single helper maps this to Three.js Y-up axes and is used everywhere.
- Direction (α, δ) → `(cos δ cos α, cos δ sin α, sin δ)`.
- The Earth is rotated about +Z by the Greenwich apparent sidereal angle for the scene time (from `astronomy-engine`). The meridian at longitude λ then faces RA = GAST + λ.
- Precession is ignored for globe rotation only.

### 4.3 Header and time
- **Header (always visible, every view):** app name, Night mode toggle, **Planning mode toggle** (§7.2), fullscreen button, scene clock, search box, navigation (Globe, Objects, Skill, Satellites, Radio, Settings).
- **Scene clock:** Now, a date-time picker, play/pause, speed (1×, 60×, 600×, 3600×), previous/next observation.
- Selecting an observation or orbit solution sets the scene clock to its time/epoch.
- **Left panel layer toggles:** my observations, estimates, tracks, reference overlay, my orbits, reference orbits, archive (all captured orbits), sites, QSO pins, QSO paths, grids.

### 4.4 Stylised look
- **Earth:** navy ocean; land as flat-tinted polygons from `world-atlas` (Natural Earth 110m); thin glowing coastlines; soft rim glow. No photo textures, no clouds.
- **Sky:** near-black, with no decorative stars. Only grids, the user's markers and overlay glyphs appear.
- **Markers:** crisp vector glyphs (dot = observation, ring = estimate, diamond = satellite, pin = QSO) with a slight glow, in a small fixed palette.
- **UI:** minimal panels, one sans typeface plus monospace for coordinates. All colours come from design tokens (CSS variables), so night mode can swap every colour.

### 4.5 Night mode (red light)
- The header toggle (shortcut `R`) switches the **entire app**, including the 3D scene, charts, forms, dialogs and focus rings, to red on black.
- Photos are shown through a red-only, dimmed filter.
- A brightness slider in the header appears while night mode is on. The mode and brightness persist.
- **No flash on load:** an inline script in `index.html` applies the saved mode before first paint.
- A fullscreen button sits next to the toggle (browser chrome can't be recoloured).
- **Check:** in night mode, an automated screenshot of each main view contains no pixel whose green or blue channel exceeds 10% of its red channel.

---

## 5. Astronomy log

### 5.1 Observation form
The form never shows a reference position while the entry is being made.

| Field | Req. | Rules |
|---|---|---|
| Object | yes | Pick existing, or create inline (name, class). |
| Time (UTC) | yes | Date-time to the second ("now" button). For Satellite-class objects, to the millisecond. |
| Site | yes | Defaults to the default site. |
| RA | yes | Accept `hh:mm:ss.s`, `hh mm ss`, `12.5h`, or degrees with `°`. 0 ≤ RA < 24h. |
| Dec | yes | Accept `±dd:mm:ss`, `±dd mm ss`, or decimal degrees. −90…+90. `-00:30:00` stays negative. |
| Equinox | yes | J2000 (default) or "of date". |
| Stated uncertainty | yes | Arcminutes; a radius the user is about 68% confident in. Default: last value used with the same method. |
| Method | yes | Star-hop & chart / setting circles / offset from reference stars / transit timing / hand-measured photo / other (free text). |
| Instrument | no | Free text. |
| Conditions | no | Seeing 1–5, transparency 1–5, Bortle 1–9, notes. |
| Notes | no | Plain text. |
| Photos | no | JPEG/PNG/WebP, any number. |
| Include in estimate | no | Default on. |

**On save:** store the raw text plus normalised J2000 values; place the marker; if the object is linked to a reference, show the **Reveal card**: separation, ΔRA·cos δ, ΔDec, whether the error was within the stated uncertainty, and the user's median error for this method.

### 5.2 Objects list
A table: name, class, number of observations, first/last observed, linked reference, current estimate error. Search plus a class filter.

### 5.3 Object panel
- Header: name, class, reference link, notes, actions (new observation, link/unlink reference, delete).
- **Estimate** (Fixed): RA/Dec, uncertainty, count used, error vs reference.
- **History**: newest first. Each row has time, site, RA/Dec, uncertainty, method, thumbnails, include toggle, offset from estimate, and error vs reference. Expand for details; edit or delete.
- **Convergence chart** (Fixed, linked): error of the running estimate vs observation count, plus each observation's own error.
- **Gallery**: all photos for the object, in a lightbox with arrow-key navigation.

### 5.4 Photos
Store the original Blob plus a ~320 px thumbnail generated on import. Optional caption. Settings shows storage used and warns above 80% of the browser quota.

### 5.5 Sites
Create, edit and delete: name, lat, lon, elevation, default flag; the Maidenhead locator is computed and shown.

---

## 6. Position maths

- **Normalise:** parse to degrees. If the equinox is "of date", convert to J2000 with `astronomy-engine`.
- **Estimate (Fixed):** convert to unit vectors **v**ᵢ with weights wᵢ = 1/σᵢ², take **m** = normalise(Σ wᵢ**v**ᵢ), and convert back. The uncertainty shown is the larger of 1/√Σwᵢ and the weighted RMS distance to **m**. Never average RA directly.
- **Outlier flag:** an observation more than 3σᵢ from the estimate made without it gets an amber icon. It is never auto-excluded.
- **Separation:** Vincenty formula. Display in ″ below 1′, ′ below 1°, else °.

---

## 7. Reference data, reveal rules, skill

### 7.1 Reference sources (bundled, offline)
- **Stars:** HYG database subset, V ≤ 6.5, J2000, with proper motion applied to the observation date.
- **Deep-sky:** OpenNGC (NGC/IC with Messier cross-reference).
- **Solar system:** computed with `astronomy-engine`.
- **Satellites:** TLEs pasted by the user (§8.3).
- The builder confirms each dataset's licence, ships preprocessed compact JSON (under 5 MB total) built by a script in `scripts/`, and adds an About page with attributions.

### 7.2 Reveal rules and Planning mode
- **Logging mode (default):** reference coordinates for an object are never shown until the user has saved at least one observation of it. Search shows names and IDs only. The overlay draws reference data only for already-observed linked objects.
- **Planning mode:** a labelled header toggle ("Planning", eye icon, shortcut `P`) next to the Night mode toggle. One click on or off, with no dialog.
  - While it's on, the full catalogue sky, all solar-system bodies and the reference orbits of every stored TLE are visible, and a slim band under the header reads "Planning mode — reference data visible".
  - The first time it's switched on, a one-line inline note says that it shows answers and that entries saved while it's on don't count toward skill stats.
  - Entries saved while it's on get `loggedInPlanningMode = true`.
  - The app opens in Logging mode on the first launch of each new local day.
- **Linking:** link an object to a reference by searching name or ID ("M31", "Vega", "HIP 91262", "Jupiter", NORAD "25544"). After the first save of an unlinked Fixed object, offer up to three reference entries within 2° as one-click links.
- **Overlay display:** muted reference glyphs; a connector from each estimate (Fixed) or each observation (Moving, using the ephemeris at that observation's time) to its reference, labelled with the separation.

### 7.3 Skill dashboard
Counts only observations of linked objects, excluding ones edited after reveal or logged in Planning mode.
- **Error over time:** scatter on a log scale, with a rolling median. Filter by method and class.
- **By method:** median error, and this month vs last month.
- **Calibration:** share of observations within the stated uncertainty (target ≈ 68%), with a "too confident / too cautious" label.
- **Satellites:** |Δr| at epoch over time (§8.4).

---

## 8. Satellites

### 8.1 Principles
- The user observes angles (RA/Dec observations of a Satellite-class object), does orbit determination **outside the app**, and enters a state vector.
- **A logged orbit is valid at its epoch.** The app records it as a successful capture and scores it only at its epoch. Drift away from the epoch is expected and is never shown as error.

### 8.2 Orbit solution form
| Field | Req. | Rules |
|---|---|---|
| Satellite | yes | Satellite-class object. |
| Epoch (UTC) | yes | Millisecond precision. |
| Frame | yes | J2000 (default) or TEME (converted to J2000 on save). |
| r (km), v (km/s) | yes | Six number fields. Pasting a line of 6 numbers fills all of them. |
| Method | yes | Gauss / Laplace / Gibbs / Herrick-Gibbs / least squares / other. |
| Observations used | no | Multi-select from this satellite's observations. |
| Notes | no | Plain text. |

Validation: reject |r| below Earth's radius. Warn, without blocking the save, if e ≥ 1 or perigee is below 100 km altitude. After saving, show the classical elements (a, e, i, RAAN, ω, ν, period, perigee/apogee altitude).

### 8.3 Reference orbits (TLE)
- The user pastes a TLE (two lines, optional name line) on the satellite's Reference tab. It is stored with its epoch. Every pasted TLE is kept.
- To compare a solution, the app uses the stored TLE whose epoch is nearest the solution epoch. It warns if the gap is more than 3 days, and says "no reference orbit available" if there is none.
- The TLE is propagated with `satellite.js` SGP4 to the solution epoch, and TEME is converted to J2000.

### 8.4 Comparison (at epoch only)
Reveal card and panel: |Δr| km, |Δv| m/s, Δr split into radial, in-track and cross-track (RIC) components, and Δa, Δe, Δi, ΔRAAN, Δω, Δperiod. Nothing is computed for times away from the epoch.

### 8.5 Drawing orbits
- Each solution is drawn as its **osculating two-body ellipse at epoch**, labelled "valid at ⟨epoch⟩". The reference orbit is drawn dashed.
- The satellite marker moves along the ellipse with two-body Kepler motion as the scene clock runs. Its opacity fades with |t − epoch|: full within one period, faint by one day. A "Δt from epoch" readout is shown.
- A "Snap to epoch" button on each solution sets the scene clock to its epoch.

### 8.6 Satellite panel
Tabs:
- **Observations**
- **Orbits**: solutions with epoch, method, |Δr|, snap-to-epoch.
- **Evolution** (§8.7)
- **Downlinks** (§9.3)
- **QSOs** via this satellite
- **Reference**: stored TLEs.

**Status** (Active / Decayed / Lost / Unknown + date + note) is set by the user. Decayed and lost satellites keep all their data and are drawn muted and dashed.

**Satellites page:** a list of all Satellite-class objects with status, number of captures, first/last capture, best |Δr|, downlink count. The globe's **Archive** layer draws every captured orbit at its own epoch geometry.

### 8.7 Orbit evolution
With two or more solutions:
- **Globe:** all of the satellite's solution ellipses drawn together, coloured on an old-to-new gradient (with night-mode equivalents). An epoch slider highlights one solution at a time and dims the others.
- **Charts:** perigee altitude, apogee altitude, inclination and RAAN vs epoch, one point per solution. When TLEs are stored, the same elements from each TLE are drawn as a line, separating real orbit change from determination error.
- **Summary:** first vs latest solution, showing Δ perigee/apogee altitude, Δi, ΔRAAN, mean altitude change per day and elapsed time.

---

## 9. Ham radio

### 9.1 Contact form
| Field | Req. | Rules |
|---|---|---|
| Callsign | yes | Upper-cased. |
| Time on (UTC) | yes | "now" button. |
| Frequency (MHz) | yes | Band derived automatically. |
| Mode | yes | SSB, CW, FM, AM, FT8, FT4, RTTY, PSK31, other. |
| RST sent / rcvd | no | |
| Their location | yes | Maidenhead (4/6/8 chars), lat/lon, or click on the globe. |
| Name, QTH | no | |
| My site | yes | Default site. |
| Power (W), propagation | no | Propagation list includes "satellite". |
| Via satellite | no | Shown if propagation = satellite; links to a Satellite object. |
| Notes, QSL sent/rcvd, photos | no | |

**On save:** compute great-circle distance and bearing from My site, and place a pin coloured by band. An optional great-circle path is drawn slightly above the surface.

### 9.2 Contacts list and ADIF
- Table with search and filters (band, mode, date range). Stats: total, unique calls, longest distance, counts by band and mode.
- **ADIF import** (`.adi`): fields CALL, QSO_DATE, TIME_ON, FREQ, BAND, MODE, RST_SENT, RST_RCVD, GRIDSQUARE, LAT, LON, NAME, QTH, TX_PWR, PROP_MODE, SAT_NAME, QSL_SENT, QSL_RCVD, COMMENT. Show a preview with row errors before committing. Rows without a location are imported but not pinned, and are listed.
- **ADIF export** (`.adi`, ADIF 3.x): all contacts or the filtered set, plus STATION_CALLSIGN and MY_GRIDSQUARE from Settings.

### 9.3 Downlinks
Form fields: satellite (required), AOS UTC (required), LOS UTC, site (required), frequency MHz (required), mode/content (telemetry, packet/APRS, CW beacon, voice, SSTV, imagery, other), equipment, SNR dB, max elevation, notes, linked orbit solution, and files.
- **Files:** images (thumbnail + lightbox), text/CSV (monospace viewer), audio (playable). Each file up to 50 MB; larger files are rejected with a message.
- Shown in the satellite's Downlinks tab with an image gallery, and counted on the Satellites page.

---

## 10. Delivery requirements (zero setup for the user)

The user must be able to use the app **without installing anything**. Set all of this up in Milestone 1 and keep it working.

1. **Live URL via GitHub Pages**
   - `.github/workflows/deploy.yml`: on push to `main`: checkout, setup Node 22, `npm ci`, `npm test`, `npm run build`, then deploy with `actions/upload-pages-artifact` and `actions/deploy-pages`.
   - Vite `base` is set to `/<repo-name>/` (read from the `GITHUB_REPOSITORY` env in CI, `/` locally). The PWA manifest `start_url` and `scope` and the service worker work under that sub-path.
   - The **first line of README.md** is the live app URL.
2. **CI on pull requests:** `.github/workflows/ci.yml` runs lint, unit tests, Playwright tests (headless Chromium) and the build.
3. **Codespaces / dev container:** `.devcontainer/devcontainer.json` (Node 22, `postCreateCommand: npm ci`, forward port 5173). Opening the repo in a Codespace and running `npm run dev` must work.
4. **Local (optional, documented):** `npm ci` then `npm run dev`.
5. **README.md** contains, in this order: the live URL; a 3-line "What it is"; "Using it" (open the URL; Install as app from the browser; your data stays in this browser at this URL, so use Settings → Export backup regularly); "Developing" (Codespaces, local); "Deploying" (push to main; one-time step: repo Settings → Pages → Source: GitHub Actions); the milestone status table.
6. **Scripts in `package.json`:** `dev`, `build`, `preview`, `test` (Vitest), `test:e2e` (Playwright), `lint`, `format`, `data:build` (regenerates the reference JSON).
7. **CHANGELOG.md**, with one entry per milestone.

### Backup (in the app)
Settings → **Export backup** produces a `.zip` containing `data.json` (all records + `schemaVersion`), `photos/` and `files/`. **Import backup** offers *merge* (by ID, newest `updatedAt` wins) or *replace*. Show a reminder when the last export is more than 30 days old. Dexie migrations are versioned from the first release.

---

## 11. Milestones

| # | Contents | Done when |
|---|---|---|
| **M1** | Repo, delivery setup (§10), scene, frames, time control, stylised Earth, night mode, Planning toggle (UI only), sites, settings | Live URL works; known time ⇒ correct LST (test + on-screen readout); night-mode pixel check passes |
| **M2** | Objects, observation form, markers, object panel, photos, estimate maths, outlier flag, Moving tracks, backup export/import | Log an observation with two photos in under 30 s; a third observation moves the estimate; a backup round-trips into an empty browser |
| **M3** | Reference data + About page, linking, reveal rules, Reveal card, overlay, Planning mode behaviour, convergence chart, skill dashboard | A linked star's Reveal card error matches the connector label and appears on the dashboard; no reference coordinates in the DOM before the first observation |
| **M4** | Satellites: solution form, elements, TLE paste, SGP4 comparison at epoch, orbit drawing and fade, status, Satellites page, Archive layer, Evolution view | An ISS vector from a known ephemeris gives \|Δr\| < 5 km against a contemporaneous TLE; perturbed vectors give the expected RIC split; evolution charts show TLE lines |
| **M5** | Ham: contact form, Maidenhead, pins/paths, list, stats, ADIF import/export, downlinks with files, PWA offline install | 500-QSO ADIF imports losslessly and renders at 60 fps; a downlink with an image + CSV shows in its satellite tab; with the network off, the installed app loads and works |

### Tests (minimum)
Unit tests: RA/Dec parsing; of-date→J2000 vs `astronomy-engine`; vector mean across 0h/24h and at the pole; separation (Mizar–Alcor ≈ 11.8′); GAST orientation; state vector ↔ elements round trip (circular, elliptical, inclined, near-equatorial); two-body propagation returns to start after one period (< 1 m); TEME→J2000; RIC decomposition; Maidenhead (`IO63ui` ≈ 53.35°N 6.29°W; invalid input rejected); great-circle distance/bearing; ADIF round trip; backup round trip.
E2E tests: the M1–M5 "Done when" flows, the night-mode pixel check, and reveal-rule enforcement.

---

## 12. Not in v1 (do not build)
View-from-site camera mode; pass prediction; automatic TLE fetching; J2/drag propagation; angle residuals; near-epoch divergence charts; manoeuvre detection; ground tracks; pass arcs for downlinks; map clustering; country/DXCC stats; duplicate-QSO detection; HEIC support; EXIF time prefill; markdown notes; Alt/Az input; LoTW/eQSL/QRZ; cloud sync or accounts; telescope or rig control; gamified milestones and badges; any feature not described in §3–§9.

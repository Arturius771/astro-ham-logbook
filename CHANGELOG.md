# Changelog

## M5 — Ham radio and offline install

- Contact form: callsign (upper-cased), time on (UTC, "Now"), frequency with the band derived from the ADIF band table, mode (SSB, CW, FM, AM, FT8, FT4, RTTY, PSK31, other), RST sent/rcvd, their location as a 4/6/8-character Maidenhead locator, "lat, lon", or a click on the globe ("Pick on globe"), name, QTH, my site (default site), power, propagation (ADIF PROP_MODE list, including satellite), via satellite (a Satellite-class object), notes, QSL sent/rcvd and photos. Live preview of the locator, distance and bearing.
- Distance and bearing are great-circle values on a spherical Earth from my site.
- Globe layers: QSO pins (one instanced draw, coloured by band, click to open), QSO paths (great circles from my site, slightly above the surface) and Maidenhead grid fields.
- Radio page: contacts table with search, band, mode and date-range filters; stats (total, unique calls, longest distance, counts by band and mode); contact panel with edit and delete.
- ADIF import (`.adi`): the 19 listed fields, with a preview of row errors and rows without a location; rows without a location are imported but not pinned, and listed. ADIF export (3.1.4) of all or the filtered contacts, with STATION_CALLSIGN (Settings → Station) and MY_GRIDSQUARE (from each contact's site).
- Downlinks: satellite, AOS/LOS, site, frequency, mode/content, equipment, SNR, max elevation, notes, linked orbit solution and files (images with thumbnails and lightbox, text/CSV viewer, audio player; 50 MB per file, larger files are refused). Shown in the satellite's Downlinks tab with an image gallery; counted on the Satellites page. The satellite's QSOs tab lists contacts made via it.
- PWA: 192 and 512 px PNG icons in the manifest; the service worker precaches the app, reference data and icons, so the installed app loads and works offline.
- Dexie schema version 5 (tables `contacts`, `downlinks`, `attachments`). Backups include them, with attachment files in `files/`; older backups import with empty tables.

## M4 — Satellites

- Orbit solution form: Satellite-class object, epoch to the millisecond, J2000 or TEME (converted to J2000 on save with astronomy-engine nutation and precession), six r/v fields (pasting a line of 6 numbers fills all), method (Gauss, Laplace, Gibbs, Herrick-Gibbs, least squares, other), observations used, notes. |r| below Earth's radius is rejected; e ≥ 1 or perigee below 100 km is a warning only. Saved in Planning mode → `loggedInPlanningMode`.
- After saving: classical elements (a, e, i, RAAN, ω, ν, period, perigee/apogee altitude) and the comparison at epoch: |Δr|, |Δv|, radial/in-track/cross-track, Δa, Δe, Δi, ΔRAAN, Δω, Δperiod.
- Reference orbits: TLEs pasted on a satellite's Reference tab (every one kept). The TLE nearest the solution epoch is propagated with satellite.js SGP4 and converted TEME → J2000; a warning above 3 days' gap, and "No reference orbit available" without one. Satellites link to a NORAD number ("25544"), from the panel or automatically from their first TLE; a TLE for another NORAD number is refused.
- Globe: each solution's osculating two-body ellipse at epoch, labelled "valid at ⟨epoch⟩", with the reference orbit dashed. A diamond marker moves along the ellipse with Kepler motion and fades with |t − epoch| (full within one period, faint by one day). Δt-from-epoch readout for the selected solution; Snap to epoch. Layers: My orbits (latest per satellite), Reference orbits, Archive (every captured orbit). Planning mode also draws every stored TLE's orbit.
- Satellite panel tabs: Observations, Orbits, Evolution, Reference (Downlinks and QSOs come with M5). Status (Active / Decayed / Lost / Unknown + date + note); decayed and lost satellites are drawn muted and dashed.
- Evolution view (two or more solutions): ellipses on an old-to-new gradient with an epoch slider that highlights one; perigee, apogee, inclination and RAAN vs epoch with TLE lines; first-vs-latest summary.
- Satellites page: status, captures, first/last capture, best |Δr|. Skill dashboard: |Δr| at epoch over time.
- Dexie schema version 4 (tables `orbits` and `tles`; object `status`). Backups include them; older backups import with defaults.

## M3 — Reference data, reveal rules and skill dashboard

- Reference data (offline, precached): HYG v4.1 stars to V 6.5 with proper motion applied to the observation date (8,920 stars), OpenNGC NGC/IC objects with Messier cross-reference (13,311 objects), and Sun, Moon and planets from astronomy-engine (topocentric from the observation's site). Built by `npm run data:build` into `public/data/` (1.2 MB). About page (Settings → About) with attributions; data licence CC BY-SA 4.0.
- Linking: link an object to a reference by name or ID ("M31", "Vega", "HIP 91262", "NGC 224", "Jupiter") from its panel, or pick a reference hit in the header search to start an observation of it. After the first save of an unlinked Fixed object, up to three entries within 2° are offered as one-click links.
- Reveal rules: in Logging mode no reference coordinates appear until the object has an observation; search shows names and IDs only.
- Reveal card after saving an observation of a linked object: separation, ΔRA·cos δ, ΔDec, within stated uncertainty, and the median error for the method.
- Object panel: reference line with link/unlink, estimate error, per-observation error, and a convergence chart (Fixed, linked). Objects list: reference and estimate-error columns.
- Globe overlay (layer "Reference overlay"): muted reference glyphs and connectors labelled with the separation, from each estimate (Fixed) or each observation (Moving, ephemeris at its time).
- Planning mode: full catalogue sky and all solar-system bodies, a band under the header, a one-time note, entries flagged `loggedInPlanningMode`, and Logging mode on the first launch of each new local day.
- Skill dashboard: error over time (log scale, rolling median, method and class filters), median by method with this month vs last month, and calibration. Counts only linked observations not logged in Planning mode or edited after the reveal.
- Dexie schema version 3 (object `refKey`; observation `revealedAt`, `editedAfterReveal`). Older backups import with defaults.

## M2 — Objects, observations, photos and backup

- Objects: Fixed, Moving, Satellite and Transient classes; Objects page with name search and class filter; header search by name.
- Observation form: pick or create an object inline; UTC time to the second (milliseconds for satellites); site; RA/Dec in hh:mm:ss, decimal hours, degrees or ±dd:mm:ss; J2000 or of-date (converted with astronomy-engine); uncertainty defaulting to the last value used with the same method; method, instrument, conditions, notes, photos, include toggle. Raw text and J2000 values are both stored.
- Object panel: notes, estimate (Fixed), history with expand, edit, delete, include toggle and offset from estimate, gallery with a lightbox (arrow keys).
- Estimate maths: 1/σ² weighted unit-vector mean, uncertainty = max(1/√Σw, weighted RMS); Vincenty separation; outlier flag (> 3σ from the estimate made without it), never auto-excluded.
- Globe: observation dots, estimate rings and great-circle tracks for Moving objects, with layer toggles; clicking a marker selects it and sets the scene clock. Previous/next observation buttons work.
- Photos: original plus ~320 px thumbnail, optional caption; red-only and dimmed in night mode. Settings shows storage used and warns above 80% of the quota.
- Backup: Settings → Export backup (.zip with data.json, photos/, files/); Import backup with merge (newest `updatedAt` wins) or replace; reminder when the last export is over 30 days old. Dexie schema version 2.

## M1 — Globe, time and delivery setup

- Project setup: React, TypeScript (strict), Vite, Tailwind, PWA manifest and service worker under the Pages sub-path.
- Delivery: GitHub Pages deploy workflow, pull-request CI (lint, unit, Playwright, build), Codespaces dev container.
- Globe: stylised Earth (Natural Earth 110m land, glowing coastlines, rim glow) inside a celestial sphere drawn at infinity.
- Frames: equatorial J2000 world frame with one Y-up mapping helper; Earth rotated by GAST from astronomy-engine.
- Layers: RA/Dec grid, celestial equator, ecliptic, Earth graticule, day/night terminator, sites.
- Scene clock: Now, UTC date-time picker, play/pause, 1×/60×/600×/3600×; GAST and LST readout.
- Night mode (`R`): red-on-black for the whole app, brightness slider, persisted, applied before first paint.
- Planning toggle (`P`): header control only.
- Settings → Sites: create, edit, delete, one default, Maidenhead locator shown.

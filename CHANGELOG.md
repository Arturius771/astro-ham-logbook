# Changelog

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

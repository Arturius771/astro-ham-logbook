# Changelog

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

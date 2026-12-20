https://arturius771.github.io/astro-ham-logbook/

# Astro & Ham Logbook

## What it is

A personal logbook for amateur astronomy and ham radio, built around a stylised 3D Earth inside a celestial sphere.
You measure RA/Dec and satellite orbits yourself; the app records each attempt and shows how close it was.
It runs in the browser, works offline and keeps all data on your device.

## Using it

- Open the URL above.
- To install it as an app, use your browser's **Install app** option (address bar or menu).
- Your data stays in this browser at this URL. Use **Settings → Export backup** regularly.

## Developing

- **Codespaces:** open the repo in a Codespace (dependencies install automatically), then run `npm run dev`.
- **Local (optional):** with Node 22, run `npm ci` then `npm run dev` and open http://localhost:5173.

Other scripts: `npm test` (unit), `npm run test:e2e` (Playwright), `npm run lint`, `npm run format`, `npm run build`, `npm run preview`, `npm run data:build`.

`npm run data:build` downloads the HYG and OpenNGC sources (pinned commits, cached in `scripts/.cache/`) and rewrites `public/data/stars.json` and `public/data/dso.json`. The generated files are committed, so this is only needed to change the reference data. They are CC BY-SA 4.0; see `public/data/LICENSE.md` and the About page.

## Deploying

Push to `main`. The Deploy workflow tests, builds and publishes to GitHub Pages.

One-time step: repo **Settings → Pages → Source: GitHub Actions**.

## Milestone status

| #   | Contents                                                                                        | Status |
| --- | ----------------------------------------------------------------------------------------------- | ------ |
| M1  | Delivery setup, scene, frames, time control, stylised Earth, night mode, Planning toggle, sites | Done   |
| M2  | Objects, observations, photos, estimates, tracks, backup                                        | Done   |
| M3  | Reference data, reveal rules, overlay, Planning mode, skill dashboard                           | Done   |
| M4  | Satellites: orbit solutions, TLE comparison, orbit drawing, evolution                           | Done   |
| M5  | Ham radio: contacts, ADIF, downlinks, offline install                                           | —      |

---
# A demo portal: what a new organisation's portal starts as, and what the
# core is tested with. Its area is a small box round the Squamish valley so
# it can use three of Nature Squamish's openly licensed layers (their
# tiles are already on the tile host). Build it with
#   PORTAL_DIR=portals/example npm run dev
# Everything here is made up but the data: "Example Watershed Society" is
# not a real organisation.
title: Squamish Valley (demo)
# What the map opens on, and the box it's cut to.
bounds: [[-123.36, 49.62], [-122.98, 49.94]]
limit: [[-123.40, 49.58], [-122.94, 49.98]]
basemap: /tiles/basemap-study.pmtiles
intro: >-
  A demo of an EcoScapes portal: one valley, three open layers and a short
  tour. Make your own from this folder.
bear:
  title: Bear
  image: /media/animals/bear.jpg
  body: >-
    Bears know their ground up close. Find where you are standing, and see
    what the land around you holds.
# Its layers are copies of Nature Squamish's entries (layers.json), read from
# its tile host as they are there: this portal builds and uploads none.
# So it names the same host and folder, and no bucket.
tiles:
  host: https://tiles.example.org
  folder: v2/
# EcoTours and EcoSites: there's no report template (so no EcoProfiles). EcoPLAN, the Data Sandbox, is switched off,
# as one open layer is too few to plan with.
modules: { ecoplan: false }
# Its own look, to show a portal re-skins every page: forest green and amber.
brand:
  colours:
    bg: "#0e1a14"
    raised: "#16261d"
    line: "#2a3f32"
    panel: "#1d4a33"
    button: "#2c7350"
    button-hover: "#256344"
    on-button: "#ffffff"
    accent: "#e8a93a"
    accent-hover: "#f0bd5c"
    on-accent: "#1a1206"
    ink: "#eef2ea"
    ink-dim: "#a3b5a8"
  font: Source Sans 3
  # Its logo, light on a dark page (a placeholder). The map's emblem is
  # brand/ecoscapes-logo.svg.
  logo: brand/logo.svg
org:
  name: Example Watershed Society
  url: https://example.org
  contact: hello@example.org
licence: Words and pictures © 2026 Example Watershed Society (a demo). Data as credited on each layer.
app:
  name: Squamish Valley Demo
  short: Valley Demo
  line: A demo EcoScapes portal.
---

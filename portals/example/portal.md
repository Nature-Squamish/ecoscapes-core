---
# A demo portal: what a new organisation's portal starts as, and what the
# core is tested with. Its area is a small box round the Squamish valley so
# it can use three of Nature Squamish's openly licensed layers (their
# tiles are already in Nature Squamish's bucket). Build it with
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
# Where the map files are (shared/tiles.mjs): the R2 bucket upload writes
# them to (bucket:) and the folder in it (folder:). With no host:, the site
# serves them itself at /map-files/ (the bucket bound to its Pages project as
# TILES); host: names a custom domain on the bucket instead. This demo's
# layers are copies of Nature Squamish's entries (layers.json), read from
# Nature Squamish's bucket (ecoscapes) as they are there: it builds and
# uploads none. Your own portal names its own bucket.
tiles:
  bucket: ecoscapes
  folder: v2/
# The portal's own address once deployed: its canonical address, and where
# `npm run dev` reads the map files from (its /map-files/).
site: https://ecoscapes-portal-demo.pages.dev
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

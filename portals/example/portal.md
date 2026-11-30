---
# A demo portal: what a new organisation's portal starts as, and what the
# core is tested with. Its area is a small box round the Squamish valley, with
# three layers made from a small data folder (docs/LAYER-SPEC.md). See it with
#   PORTAL_DIR=../ecoscapes-portal-demo npm run dev     (from the core's folder)
# Everything here is made up but the data: "Example Watershed Society" is
# not a real organisation.
title: Squamish Valley (demo)
# What the map opens on, and the box it's cut to.
bounds: [[-123.36, 49.62], [-122.98, 49.94]]
limit: [[-123.40, 49.58], [-122.94, 49.98]]
basemap: /tiles/basemap-study-z15.pmtiles
intro: >-
  A demo of an EcoScapes portal: one valley, three open layers and a short
  tour. Make your own from this folder.
# The last page of every post (Take this with you). A post can say its own
# in place of any of these, under its own closing:.
closing:
  eyebrow: Keep going
  title: Take this with you
  body: >-
    What you just did here — stand still, look properly, notice what has changed, tell its story — works anywhere in the Sea-to-Sky. Add this website to your home screen, and pick it back up the next time you have a story to share.
  note: >-
    Keep an eye out for more posts in the Sea-to-Sky. Each one tells a unique and changing story of this landscape.
  # Opens the map, where the other posts are too.
  action: Explore the map
  # The second button, beside it.
  install: Add to home
  # Under the map's button: the list of posts.
  stories: More Stories
  # Under Add to home, where about_link says. Left out, no button.
  about: About Us
bear:
  title: Bear
  image: /media/animals/bear.jpg
  body: >-
    Bears know their ground up close. Find where you are standing, and see
    what the land around you holds.
# Where the map files are (shared/tiles.mjs): the R2 bucket sync uploads them
# to (bucket:) and this portal's folder in it (folder:). With no host:, the
# site serves them itself at /map-files/ (the bucket bound to its Pages project
# as TILES); host: names a custom domain on the bucket instead. This demo
# shares Nature Squamish's bucket, in a folder of its own. Your own portal
# names its own bucket, and needs no change to the folder.
tiles:
  bucket: ecoscapes
  folder: demo/
# Where the layers' GeoTIFFs and styles are: a name, looked up on your Mac in
# ~/.config/ecoscapes/sources.json, so no one's folder path is in the repo.
data:
  source: EcoScapes-Demo-Data
# The layer of protected areas, which reports measure against.
protected: protected-areas
# The portal's own address once deployed: its canonical address, and where
# `npm run dev` reads the map files from (its /map-files/).
site: https://ecoscapes-portal-demo.pages.dev
# Whether search engines may list its pages. Off: this is only a demo. Make
# yours true when it's ready to be found.
search-engines: false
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

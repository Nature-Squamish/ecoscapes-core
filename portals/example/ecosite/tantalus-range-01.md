---
# Borrowed from Nature Squamish's portal for the demo, as it is there: its
# panorama and pictures are Nature Squamish's (copied into media/).
title: Tantalus Range
# In the works: shown in dev, left out of the built site until this is true.
published: true
place: Sea-to-Sky · above the Cheakamus River, BC
installed: 2026-09-28
lat: 49.84631
lng: -123.15001
intro: >-
  Mount Tantalus and the jagged peaks of its range rise to the south-west,
  under snow all year. Squamish Nation history tells of Tl'elhnáyem,
  mountain-goat hunters, and their Skipképalu (hunting dogs), caught here in a
  ferocious blizzard and turned into these mountains: the peaks are the
  hunters' spears, the foothills their dogs, still under the same blanket of
  snow.
hero:
  src: /media/tantalus-range-01/hero.jpg
  # Framing of the still. Re-rendered from these on build, and on save in dev.
  yaw: 256
  pitch: 2
  vfov: 75
pano:
  src: /media/tantalus-range-01/pano.jpg
  card: /media/tantalus-range-01/pano-card.jpg
  # Where the drone was: from the stitched panorama's own data (Cheakamus
  # Valley_pano.dng, the same photo as pano.jpg), 23.8 m above where it took off.
  drone: { lat: 49.845158, lng: -123.151670, altitude: 352.8 }
  rail:
    title: Eagle
    image: /media/animals/eagle.jpg
    body: >-
      Eagles see far more sharply than we do, and from high above they take
      in a whole valley at once. Look around you and find your place in this
      landscape.
  caption: A full turn over the Cheakamus River, facing the Tantalus Range.
  # From Mt Tantalus's summit in the panorama, at its bearing from here (256,
  # read off the pano by the maintainer). Not yet checked on site. Check it with
  # /ecosite/tantalus-range-01/?aim before trusting the markers: a residual error is
  # a constant, and correcting it moves this and every bearing below together.
  north: 30.1
  startYaw: 256
  declination: 16
  startPitch: 0
  # Bearings from the estimate above -- turn to each with ?aim and paste the
  # `marker` block it prints.
  markers:
    - yaw: 256
      pitch: 8
      title: Mount Tantalus
      body: The highest peak of the range, 2,608 m.
      place: above
      radius: 10
    - yaw: 282
      pitch: 5
      title: The hunters' spears
      body: In Squamish Nation history, the jagged peaks are the spears of the Tl'elhnáyem, the mountain-goat hunters.
      place: above
      radius: 14
    - yaw: 200
      pitch: -10
      title: Towards Squamish
      body: The valley runs south to Brackendale and the town.
      place: above
      radius: 16
    - yaw: 170
      pitch: -60
      title: Above the Cheakamus River
      body: Where you are right now.
      place: above
      radius: 35
# The story between the panorama and "Add your photograph": a story in
# ecosite/stories/, by its file name, filmed for phones with
# `npm run render:story -- <story>`.
story: tantalus-range
capture:
  prompt: Help us tell the story of this landscape. Snap a photo of the view, and share it with us.
  shareTo: EcoScapes
closing:
  eyebrow: Keep going
  title: Take this with you
  body: >-
    What you just did here — stand still, look properly, notice what has changed, tell its story — works anywhere in the Sea-to-Sky. Add this website to your home screen, and pick it back up the next time you have a story to share.
  note: >-
    Keep an eye out for more posts in the Sea-to-Sky. Each one tells a unique and changing story of this landscape.
  action: Explore the map
  install: Add to home
---

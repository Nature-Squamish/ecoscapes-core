<!--
  The preset views on the map's search page: one card each (docs/NEW-PORTAL.md).
  Under each "## Title", a line each:
    about:     a short line for the card
    map:       a layers.json id, then if wanted an opacity (0 to 1) and a colour
               scheme (gold, glacier, forrest...); the first is at the bottom
    at:        longitude, latitude, zoom (left out, the map stays where it is)
    pitch:, bearing:   if wanted
    interpret: how to read the map, shown by "Learn about this map"; a blank
               line starts a new paragraph
-->

## The valley from above
about: The valley as a raven would see it.
map: true-colour
at: -123.15, 49.77, 10.5
interpret: This is a cloud-free satellite picture in natural colour, so dark green is forest, grey is rock and bare ground, and white is snow and ice.

Straight lines and pale patches are where people have cleared or built.

## What covers the ground
about: Forest, wetland, snow and the built-up land between.
map: true-colour 0.6
map: land-cover 0.8
at: -123.15, 49.72, 11
interpret: Each colour is one kind of ground cover. Look for coniferous forest <Coniferous Forest> on the slopes, freshwater wetland <Freshwater Wetland> and open water <land-cover:Water (Open/Fresh)> on the valley floors, and snow and ice <Snow & ice> up high. Look for the small, bright patches of built-up land along the valley floor against the large forested slopes.

## Parks and conserved land
about: Where land is set aside, over the ground it protects.
map: land-cover 0.5
map: protected-areas 0.8 gold
interpret: The gold shows parks, reserves and other conserved land. Notice how much of it sits on the high ground, and how little of the valley floor has the same protection.

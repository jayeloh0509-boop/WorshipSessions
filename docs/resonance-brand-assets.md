# Resonance brand assets

Status: evaluated on the isolated review branch. Assets are **available but not adopted**.

## Assets in this branch

- `frontend/src/assets/resonance-emblem.svg` — simplified musical emblem: three engraved
  staff lines folded into a W. Flat, `currentColor`, transparent, no threads, no bloom,
  no gradient, 64px viewBox with 8px clear space.
- The wordmark is not a file yet: it is live serif type (`.res-title` in
  `frontend/src/styles/auth-entry.css`) plus an inline brass italic. Keeping it as type
  means it inherits the reader's installed serif, stays selectable and translatable, and
  needs no font licensing.

## Legibility criteria (must all hold before adoption)

- Cap height at least 24px for the wordmark, x-height at least 8px.
- Ivory `#fff6e4` and brass `#f7d49a` each at least 4.5:1 against emerald `#155b49`.
- The italic "Sessions" must stay readable at 12px; below 20px use solid brass, never a gradient.
- Emblem: five staff lines smear at 16px, so the icon variant uses three lines with a
  stroke of at least 1.5px at 16px.
- Emblem must stay distinct in greyscale and optically centred on the W valley.
- Clear space of one stroke width on every side.

## Current measurements

- Ivory on the solid emerald reference: 7.45:1. Brass: 5.65:1. These are token comparisons, not measurements of every pixel of the gradient.
- Emblem strokes are 2.4px at 64px, which scales to 0.6px at 16px; this misses the 1.5px target. Keep the three-line study for larger surfaces; neither variant is approved at icon size.

## Why existing icons were not replaced

Replacing `frontend/public/favicon.svg`, `frontend/src/assets/favicon.svg` and
`frontend/src/assets/logo.svg` requires all of: a versioned vector source; exports at
16/32/48/180/192/512 plus a maskable 512 with content inside the 80% safe area; an
on-device legibility pass in both light and dark appearance; renamed filenames so caches
bust; and the previous icons kept for rollback. The emblem has not been through an
on-device pass yet, so the application icons are untouched.

## Recommendation

Evaluate the emblem inside the application chrome first (nav, empty states), where it can be
tested at real sizes against the D2 surfaces. Treat app-icon replacement as a separate
milestone with its own export and on-device evidence.

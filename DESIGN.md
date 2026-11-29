# Fender Bender visual direction

Fender Bender looks like a late-shift garage with a miniature street outside. The browser chrome is restrained so the 3D diorama and its clearances carry the experience.

- Asphalt `#0a151b` grounds the menus. Petrol `#12242b` supports cards and controls. Chalk `#fbf3de` is the main foreground. Road paint `#ffd269` marks the primary action. Celadon `#93d2be` marks completed objectives. Rust `#f4927c` signals contact. The runtime values live in `src/styles.css`.
- Barlow Condensed sets the game’s two-line title and work-order headings. DM Sans keeps controls and supporting copy readable. Small numeric labels identify real jobs and progress.
- The title opens on a full-bleed, high-angle miniature parking scene, with the title and Play control anchored in its quiet left side. Campaign screens use compact work orders and familiar road markings. Gameplay puts the scene first with a thin HUD and an objective panel that avoids the central lane.
- Vehicle silhouettes, world-space obstacle boundaries, and bay geometry stay consistent across presets. Guidance and objective states pair color with a label or shape.
- Show explicit loading and interruption states, retain focus and progress where appropriate, and leave all driving inputs neutral after a modal. Respect device safe areas, both landscape directions, high contrast, and reduced motion.

[Game design and interaction rules](docs/game-design.md) · [Art and asset production](docs/production-design.md)

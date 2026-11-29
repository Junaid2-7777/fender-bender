# Fender Bender visual direction

Fender Bender looks like a late-shift garage with a miniature street outside. The browser chrome is restrained so the 3D diorama and its clearances carry the experience.

- Asphalt `#0a151b` grounds the menus. Petrol `#12242b` supports cards and controls. Chalk `#fbf3de` is the main foreground. Road paint `#ffd269` marks the primary action. Celadon `#93d2be` marks completed objectives. Rust `#f4927c` signals contact. The runtime values live in `src/styles.css`.
- Barlow Condensed Bold sets the upright, two-line chalk wordmark and the garage headings. DM Sans keeps controls and supporting copy readable. Save the road-paint yellow for the main action and clear guidance.
- The parking-bay mark frames a yellow car with four celadon corner strokes. Use the same artwork on the title and browser tab. The main menu pairs the wordmark and one parking diorama with Play, Options, and Credits. Play has the solid road-paint treatment. Options and Credits use quiet text buttons. Show campaign progress in the garage, where it helps players choose a job.
- Blender portraits of the three vehicle classes carry the same painted-model treatment into the garage, where actual course photos appear in the work orders. Gameplay puts the scene first with a thin HUD and an objective panel that avoids the central lane.
- Vehicle silhouettes, world-space obstacle boundaries, and bay geometry stay consistent across presets. Guidance and objective states pair color with a label or shape.
- Show explicit loading and interruption states, retain focus and progress where appropriate, and leave all driving inputs neutral after a modal. Respect device safe areas, both landscape directions, high contrast, and reduced motion.

[Game design and interaction rules](docs/game-design.md) · [Art and asset production](docs/production-design.md)

## Title artwork

The title diorama uses the same hatchback, estate, compact, and foliage meshes that appear in playable scenes. The model curb, painted bay, and warm key light carry the look across the menu and courses. The Python scene is the source for the rendered WebP. [Parking-bay mark](public/favicon.png) · [Title diorama](public/art/cover-diorama.webp) · [Blender render script](tools/render-cover.py)

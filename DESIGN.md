# Fender Bender visual direction

Fender Bender looks like a late-shift garage with a miniature street outside. The browser chrome is restrained so the 3D diorama and its clearances carry the experience.

- Asphalt `#0a151b` grounds the menus. Petrol `#12242b` supports cards and controls. Chalk `#fbf3de` is the main foreground. Road paint `#ffd269` marks the primary action. Celadon `#93d2be` marks completed objectives. Rust `#f4927c` signals contact. The runtime values live in `src/styles.css`.
- Barlow Condensed sets the game’s two-line title and work-order headings. DM Sans keeps controls and supporting copy readable. Small numeric labels identify real jobs and progress.
- The title opens on a full-bleed, high-angle miniature parking scene, with the title and Play control anchored in its quiet left side. Campaign screens use compact work orders and familiar road markings. Gameplay puts the scene first with a thin HUD and an objective panel that avoids the central lane.
- Vehicle silhouettes, world-space obstacle boundaries, and bay geometry stay consistent across presets. Guidance and objective states pair color with a label or shape.
- Show explicit loading and interruption states, retain focus and progress where appropriate, and leave all driving inputs neutral after a modal. Respect device safe areas, both landscape directions, high contrast, and reduced motion.

[Game design and interaction rules](docs/game-design.md) · [Art and asset production](docs/production-design.md)

## Title artwork

[Title street WebP](public/art/title-street.webp) was created with built-in OpenAI ImageGen and encoded as WebP for the menu. The playable scenes use the Blender models and game geometry.

<details>
<summary>Image generation prompt</summary>

Create a 16:9 landscape video-game title screen background with NO typography. A handmade medium-poly 3D scale model of a European-inspired curbside switchback parking lane at blue hour, viewed from a fixed high three-quarter overhead orthographic game camera. A beautifully modeled butter-yellow compact hatchback is the hero, angled gently rear-first toward a marked curbside slot on the right half, between an ice-blue two-door wagon and a short warm white car. Warm miniature lampposts, small yellow painted parking lines, concrete curb and matte asphalt, evergreen planters, a teal garage wall and tiered stepped city architecture hug the far right and top right. Studio-quality playful tactile model surfaces, chunky bevels, real scene depth and soft shadows, restrained environment detail. Compose the vehicles and all high-contrast detail in the right 58 percent. The entire left 42 percent fades naturally into deep midnight asphalt or shadow with very few details, to leave room for white title and menu buttons added in code. A diagonal curb gently separates the open left and detailed right. Muted navy, petrol blue and slate, a single rich golden-yellow hero. Moody but readable and inviting. Edge-to-edge cinema composition, sharp scaled model, no tilt-shift blur, no people, no text, no logos, no UI, no watermark.

</details>

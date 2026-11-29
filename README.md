# Fender Bender

Fender Bender is a 3D browser game about getting vehicles into tight spaces and getting them back out. You might park a compact car at the start of a shift, then come back to find a delivery van blocking the route you used to get in.

## Play locally

Requires Node.js 22.12+ and a browser with WebGL 2. In the repository directory, run:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Select **Play**, choose **Car**, **SUV**, or **Truck + trailer**, and start any maneuver's **Guided** job. Finish Guided to open **On Demand**, then finish On Demand to open **Solo** for that maneuver. The campaign contains 90 playable jobs. Progress and options are saved in the current browser.

Run `npm test` for the simulation and campaign checks. Run `npm run build` and `npm run preview` to verify the production build. The `dist/` directory can be served by a static web host.

Vehicle GLBs in `public/models/` were made in Blender. Regenerate them with `blender -b -t 2 --python tools/generate-models.py`. Production builds include losslessly compressed models for on-demand loading and the original GLBs for browser fallback. The garage portraits use the same vehicles and can be regenerated with `blender -b --python tools/render-vehicle-portraits.py`. Use `node tools/render-job-previews.mjs` to recapture the playable courses. [Third-party licenses](public/licenses)

## Design documentation

- [Game design and roadmap](docs/game-design.md) covers menus, controls, camera, landscape play, assistance, and progression.
- [Art and production design](docs/production-design.md) covers the medium-poly visual style, level-specific loading, graphics settings, and handheld performance targets.
- [Car](docs/levels-car.md), [SUV](docs/levels-suv.md), and [Truck + trailer](docs/levels-truck.md) each have ten maneuver families and 30 scenarios across Guided, On Demand, and Solo.
- [Parallel-parking scenario catalog](docs/parallel-parking.md) collects 48 additional briefs and links to video references for entry, recovery, departure, and articulated staging.

## Three modes

| Mode | What you practise | Example job |
| --- | --- | --- |
| **Car** | Setting up a turn, reversing into a bay, and making a second pass when you need it. | Parallel park, then get the car out after the gaps in front and behind have shrunk. |
| **SUV** | Judging the space needed by a wider, longer vehicle and watching its front end swing. | Back out of a narrow bay beside a pillar without clipping it. |
| **Truck + trailer** | Managing the angle at the hitch and leaving room for the trailer as it turns. | Back into a loading bay, or get the entire rig out of an awkward dead end. |

## How it plays

- Steer, move forward or reverse, and stop. Use the same core controls in all three modes.
- Drive through garages, side streets, and loading areas. While stopped, select **Overview** to check the shape of the lot from above. Moving returns you to the driving camera.
- Parking jobs end when the vehicle is stopped inside the marked bay. Exit jobs end when the entire vehicle, including the trailer if attached, clears the exit.
- Guided jobs coach you through each step. On Demand jobs offer a hint when you ask, and a second request in the same position can reveal the next move. Solo jobs leave the route to you.
- A contact replay shows the corner that hit and the two seconds before impact. Find it in Pause and after finishing a job with contact.
- Pulling forward and trying again is part of the challenge. The priority is getting through cleanly, not beating a clock.

## Screen and controls

Gameplay runs in landscape. On a phone or tablet, turn sideways to load a job. Rotating during a run clears the controls and pauses the attempt until you resume.

- **Menus.** Use the arrow keys to move, **Enter** to select, and **Esc** to go back. In the garage, **←/→** changes vehicles and **↑/↓** changes maneuvers. **Enter** moves from the vehicle to its maneuvers and then to the jobs. **Tab** also reaches the buttons and form controls.
- **Keyboard driving.** By default, use **←/→** or **A/D** to steer, **↑/↓** or **W/S** to drive or reverse, and **Space** to brake. Hold **Shift** to crawl. **H** requests a hint in On Demand, and **Esc** pauses. Customize driving bindings in Options.
- **Touch.** Hold an arrow to steer and hold **D** or **R** with your other thumb. Tap **Slow** to toggle precision speed. Hold **Stop** to brake. You can swap the pads in Options.

The game practises spatial judgment at low speeds. It is not a substitute for real-world driving instruction.

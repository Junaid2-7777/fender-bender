# Fender Bender

Fender Bender is a 3D browser game about getting vehicles into tight spaces and getting them back out. You might park a compact car at the start of a shift, then come back to find a delivery van blocking the route you used to get in.

## Play locally

Requires Node.js 22.12+ and a browser with WebGL 2. In the repository directory, run:

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Select **Play**, choose **Car**, **SUV**, or **Truck + trailer**, and start the first Guided job. The campaign contains 90 playable jobs. Progress and options are saved in the current browser.

Run `npm test` for the simulation and campaign checks. Run `npm run build` and `npm run preview` to verify the production build. The `dist/` directory can be served by a static web host.

Vehicle GLBs in `public/models/` were made in Blender. Regenerate them with `blender -b -t 2 --python tools/generate-models.py`. The browser loads models for the selected job on demand. The menu stills are taken from the playable jobs and can be regenerated with `node tools/render-job-previews.mjs`. [Third-party licenses](public/licenses)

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
- Drive real-time 3D vehicle models through garages, side streets, and loading areas. A stable overhead camera keeps the whole vehicle and its surroundings visible.
- Parking jobs end when the vehicle is stopped inside the marked bay. Exit jobs end when the entire vehicle, including the trailer if attached, clears the exit.
- Practice jobs can show a predicted path for the full vehicle footprint. Later jobs remove the guide and use unfamiliar layouts. A contact replay shows which corner hit and how the vehicle was positioned.
- Pulling forward and trying again is part of the challenge. The priority is getting through cleanly, not beating a clock.

## Screen and controls

The game is designed for **landscape play only**. Desktop players use a keyboard. Phones and tablets use landscape touch controls for steering and movement. In portrait, gameplay pauses, inputs clear, and a rotate-device prompt appears. Turning the device back does not reset the job.

The game practises spatial judgment at low speeds. It is not a substitute for real-world driving instruction.

# Fender Bender

Fender Bender is a 3D parking game for the browser. Fit a hatchback between two parked cars, turn an SUV around in a walled yard, or reverse an articulated truck into a loading bay. Each job is a small, playable diorama with its own vehicles, sight lines, and obstacles.

![Fender Bender’s scale-model street and parked cars](public/art/cover-diorama.webp)

## Play

Install Node.js 22.12 or newer and open the project in a browser with WebGL 2.

```sh
npm ci
npm run dev
```

Open the local address Vite prints. Pick **Play**, then choose **Car**, **SUV**, or **Truck + trailer**. There are 10 maneuvers per vehicle class and three jobs per maneuver, for 90 jobs in total. You can start any maneuver immediately. Each job loads only the models it uses. Progress and options stay in the current browser.

- **1 · Guided.** Follow the dashed line and steer left or right at the marked points. **Center wheel** means release steering. Steering cues name the control to use in either gear. Stop at a crossbar before changing between forward and reverse. If you hit something, you can back away and carry on.
- **2 · On Demand.** Play a tighter layout and use **Hint** if you get stuck. A collision ends the run.
- **3 · Solo.** Take on the tightest layout with the objective and road markings. A collision ends the run.

Parking counts once you stop fully inside the marked bay. Exits count once the whole vehicle clears the stripe. In a turnaround, bring the whole vehicle into the marked area, turn within its boundary, and leave facing the exit. With a trailer, both the cab and the trailer have to make it through.

```mermaid
flowchart TD
    Garage["Garage · choose any of 30 maneuvers"] --> A["Guided"]
    A -->|Finish Guided| B["On Demand"]
    B -->|Finish On Demand| C["Solo"]
    C -->|Finish Solo| Result["Review result · return to the garage or choose the next maneuver"]
    A -->|Collision| Recover["Stop, review the contact, and carry on"]
    Recover --> A
    B -->|Collision| Failure["Fender bent · review contact or retry the same job"]
    C -->|Collision| Failure
    Failure -->|Choose a different job| Garage
```

## Controls

- **Menus.** Move with the arrow keys, select with **Enter**, and go back with **Esc**. In the garage, **←/→** changes vehicle class and **↑/↓** moves through maneuvers. **Tab** also reaches buttons and settings.
- **Driving.** Use **←/→** or **A/D** to steer and **↑/↓** or **W/S** to drive or reverse. **Space** brakes, **Shift** holds precision speed, **Esc** pauses, and **H** requests an On Demand hint. You can change driving keys in Options.
- **Touch.** Turn your device sideways. Hold a steering chevron with one thumb and a pedal with the other. **↑** accelerates, **↓** reverses, and the **brake** symbol stops the vehicle. Tap the **turtle** for precision speed. Swap the pads in Options. Rotating during a job pauses the run.
- **Cameras and replay.** While stopped, use **Overview** to read the whole lot. Contact replay shows the approach and the point of impact. Find it in Pause during Guided or on the outcome screen after a collision.

## How the code fits together

- `src/campaign/` defines jobs, phases, obstacles, coaching, and any layout changes when you return to a parked vehicle. The catalog loads the chosen vehicle class on demand.
- `src/simulation.ts` is the source of truth for movement, contact, and objectives. The same footprint checks cover a compact car, a wider SUV, and both bodies of an articulated truck.
- `src/game-session.ts` connects keyboard and touch input, the fixed 60 Hz simulation, and interpolated rendering. `src/world/` builds the active Three.js scene from the job and shares its footprint data with the painted marks and camera.
- `src/main.ts` and `src/screens.ts` own the garage and dialogs. `src/progress.ts` and `src/settings.ts` store progress and preferences. `src/audio.ts` plays recorded engines, road noise, controls, and contacts.

```sh
npm test         # Simulation, progression, layout checks, and clean routes through all 90 jobs
npm run build    # Type-check and build the static site into dist/
npm run preview  # Open the production build locally
```

Models under `public/models/` were made in Blender. Use `blender -b -t 2 --python tools/generate-models.py` to rebuild them and `blender -b --python tools/render-vehicle-portraits.py` to refresh the garage portraits. `node tools/render-job-previews.mjs` recaptures the course thumbnails in Chrome. You can pass job IDs such as `C07-B C09-A` to update selected images. The production build includes losslessly compressed models and the original GLBs as a fallback.

After editing a Guided layout or its keyboard route, run `npx tsx tools/generate-guided-routes.ts` to refresh the painted line from the verified clean drive.

## Design and credits

- [Game design and roadmap](docs/game-design.md), [visual direction](DESIGN.md), and [art and production notes](docs/production-design.md)
- [Car jobs](docs/levels-car.md), [SUV jobs](docs/levels-suv.md), and [truck and trailer jobs](docs/levels-truck.md)
- [Parallel parking scenarios and video references](docs/parallel-parking.md)
- Built by Junaid. [Recorded audio credits and licenses](public/licenses/audio.txt) · [Third-party licenses](public/licenses)

# Fender Bender game design

Fender Bender is a 3D browser game about fitting vehicles through awkward spaces. Set up a turn, watch the corner most likely to hit, and make another pass when the angle is wrong. A small move can take a compact car out of trouble. The same move in a truck can send the back of its trailer toward a wall.

The campaign proposes **three vehicle classes, ten maneuver families per class, and three playable scenarios per family**. The 30 families yield 90 scenarios. Within a family, a player learns the maneuver with live coaching, tries it in a new setting with hints on demand, and applies it independently in a third layout. [Car levels](levels-car.md) · [SUV levels](levels-suv.md) · [Truck and trailer levels](levels-truck.md)

The parallel-parking catalog adds 48 briefs that can inform the core curbside jobs or become later families. The production chapter establishes the visual style and the asset lifecycle for whichever scenario is selected. [Parallel-parking scenarios and video references](parallel-parking.md) · [Art and production design](production-design.md)

## The kind of game this is

- **Read the space.** The player should be able to see why a route is tight and how the vehicle will fit. Targets, curbs, pillars, parked vehicles, and barriers all need clear ground positions.
- **Make small, deliberate moves.** The challenge comes from geometry and steering. A player can stop to think, reverse their last movement, or use several small corrections. Standard jobs have no timer and corrections carry no penalty.
- **Learn a maneuver that travels.** The third scenario must feel unfamiliar while rewarding the same observation or setup as the first. If the player can succeed by repeating a memorized sequence of button presses, the variants are too similar.
- **Drive three meaningfully different vehicles.** Car teaches approach and placement. SUV teaches a larger front swing, a longer turning envelope, side clearance, and selected overhead-clearance puzzles. Truck + trailer introduces a second body that can cut inside a bend while travelling forward and pivot independently while backing.
- **Make each location worth arriving at.** Use artistic medium-poly models, a consistent visual language, and places that feel distinct at a glance. Every location still has to read clearly from the driving camera.

The inputs are intentionally simple and the game uses game-specific handling. Road rules, licensing, traffic compliance, and real-world driving instruction are outside the game's purpose. The campaign starts with authored situations and stationary hazards. A chapter can change a parked vehicle or barrier between phases when the job makes that change explicit.

## Menus and player flow

### Main menu

The opening screen has **Play**, **Options**, and **Credits**, in that order. A still image or lightweight illustration introduces the visual world while the menu remains immediately usable. Menu navigation does not require loading a 3D scene.

### Play

1. Choose **Car**, **SUV**, or **Truck + trailer**. Each choice shows its handling focus, progress through its campaign, and the last family played, if available. All three vehicle classes are open from the start.
2. Choose a maneuver family. Show the maneuver name, a plain-language objective, and the progress of its three scenarios. Preserve the selected class and scroll position when the player returns from a job.
3. Choose **Guided**, **On Demand**, or **Solo** from the family. A card shows the location, vehicle, job type, and completion state. An optional small still can convey the setting without downloading its model. For locked variants, show the exact requirement to open them.
4. Selecting a playable scenario begins loading only that scenario's assets. Use the loading screen to show the job objective, its start direction, and the control for pausing. The player can cancel back to selection. Once the scene is ready, a short briefing shows the marked goal and the player starts when ready. The first Guided job in each class shows how to steer and move together, brake, and use precision speed on the active input type.
5. Finish and choose **Next scenario**, **Retry**, or **Level select**. **Next scenario** goes to the next variant in the current family. After On Demand, show **Next family** as a secondary action where another family is available. After Solo, **Next family** becomes primary. At the end of a class, the last result offers **Level select** and **Retry**. A completed family remains replayable.

The first family's Guided scenario is open in every class. Guided completion opens On Demand. On Demand completion opens Solo and the next family in that same class. Solo counts toward finishing the class and is optional for reaching later families. Where another scenario offers a specific useful prerequisite, put it in the briefing as a practice link. Each of the 90 scenarios has its own completion record regardless of order or retries.

The pause menu offers **Resume**, **Restart**, **Options**, and **Level select**. Restart and exit ask before discarding a live attempt once the player has moved. The pause menu remains available after a contact or while a hint is visible. A compound job can expose **Restart checkpoint** as a separate choice when the chapter has an authored checkpoint.

### Options

- **Graphics.** Auto, Low, Medium, and High presets change rendering workload while preserving obstacle visibility, vehicle dimensions, and collision behavior. Show the active choice and let the player override Auto.
- **Audio.** Master mute and separate sliders for music, vehicle and environment sounds, and UI sounds. Apply changes immediately and save them across sessions where storage is available.
- **Controls.** List keyboard and touch inputs, offer key remapping for driving actions, allow swapping touch control sides, and offer the same lower-speed precision control on both input types. Show conflicts before accepting a binding.
- **Display and accessibility.** Offer readable text sizing, high-contrast markings, reduced motion, and an explicit fullscreen action where available. Standard objective marks use color, line style, and symbols together. No required information relies on sound, color, or vibration alone.
- **Progress.** Show whether progress can be saved on the device. Offer a confirmed reset with clear wording about the data being cleared.

### Credits

Show **Built by Junaid** and a link to the repository. Give collaborators and asset, audio, font, and open-source acknowledgments space to grow as credits are known. Where applicable, pair attribution with the license and source. [Fender Bender repository](https://github.com/Junaid2-7777/fender-bender)

## What the player does in a job

Read the briefing and find the goal, move into position, watch the relevant vehicle edge, and check the result before stopping or exiting. A common decision loop is **look → steer → inch forward or back → stop → reassess**. The player can use any valid route inside the authored play area.

- **Park.** At a settled stop, the full required footprint must be inside the marked parking region and within its authored heading tolerance. A truck job can check the tractor and trailer separately or use a single rig region with independent heading limits. The instruction specifies nose-in, reverse-in, parallel, or a designated direction when it matters.
- **Enter from a specified direction.** When a nose-first or rear-first entry is itself the lesson, mark and score the entry mouth. An incorrect entry stays recoverable by returning the entire vehicle to the approach lane and trying again. Allow short corrections at or inside the mouth after a valid entry.
- **Traverse or exit.** The full vehicle, including its trailer and any relevant rear overhang, must cross the finish line in the marked direction. Where an obstacle makes the route itself the lesson, a second gate or mandatory approach corridor can establish the intended route. Avoid indirect triggers the player cannot see.
- **Turn around.** Use a marked turning area or constrained route, then leave through an exit in the required direction. A plausible multi-point turn is valid. Authored blockers enforce the spatial constraint.
- **Complete a sequence.** A multi-stage job records each stop or gate in order. After a valid park, the job may show a short time jump and update the layout before asking the player to drive out. Apply the new layout only at a settled checkpoint and verify the player vehicle stays clear of the new obstacles. The briefing describes both phases without giving away the solution.

Markings should tell the player why a job is still live. If the car is partly in the bay, highlight the missed edge. If a parked truck is aligned but its trailer is still across the bay line, highlight the trailer footprint. Keep this feedback descriptive in Solo. Wait for a brief settled stop before awarding a park, and cancel a pending award if the player moves again.

### Contact, recovery, and results

On a blocking contact, stop short of penetration, identify the affected part of the vehicle, and let the player steer or back away. A sustained scrape or a held input against the same wall counts as one contact until the shapes separate. A physical impact to the body, mirror, roof, or trailer counts. A missed gate, encroachment on a painted keep-clear area, or reaching the hitch's mechanical angle limit gets its own feedback without adding contact. Preserve the current position and the relevant gear or direction state when safe, and require new movement input after a blocking stop. A confirmed restart is available even if the vehicle is wedged.

Use a brief local contact marker and restrained sound. A compact optional replay can freeze the first point of contact and show the vehicle or rig orientation. Save positions for replay independently of the scenery animation, so playback is clear on every graphics preset. The player may dismiss the replay and continue from the current pose. In Solo, feedback identifies the event that happened and leaves the recovery decision to the player.

Award **Complete** when the objective is met and **Clean** when the entire attempt is completed without a counted blocking contact. Checkpoint refresh preserves the whole-attempt contact total. A full restart begins a fresh attempt. Results can show contact count and hints used as descriptive feedback, with no grade deduction for taking a hint, pulling forward, or taking extra time. Optional clean performance belongs on the results screen and family card. An instructor's ideal turn count is a playtest observation and never a scoring target.

## Three scenarios per maneuver

Use **A / B / C** in stable scenario IDs. The player-facing labels are **Guided**, **On Demand**, and **Solo**. Each variant is a separate job with its own start, objective geometry, location, surrounding vehicles, and player model. A location can share a modular kit with another job and still have a distinct layout, lighting palette, and landmark. Use visually different bodies built around the same handling class and comparable footprint for a family, unless the difference in geometry is a named part of its lesson.

### A · Guided

Guided teaches when to steer, which way, what to line up, and what to watch next. It starts with a wide view of the goal, then breaks the maneuver into two to five short cues that react to the position and direction of travel. Present one cue at a time. Let the player stop, reread it, or dismiss its display. A dismissed cue stays hidden until another cue is triggered or the player reopens the current one. Advance based on useful geometry, such as crossing an approach zone while moving in the intended direction or pausing once the body is aligned.

A useful cue combines an action and a reference. For example, “Stop when your rear wheel is beside the back of the blue car.” A curb, post, or painted seam can be highlighted briefly and described by shape or position as well as color. A short predicted sweep can show where the front outside corner and rear inside corner go if the player holds the current steering. Make the span short enough to read and cover the full footprint, including the trailer where applicable. The path updates with steering and disappears when the cue is dismissed.

When a player overshoots a cue, recover based on the actual pose. For instance, a missed setup may show “Pull past the bay and line up with the post again.” Recognize a completed objective even if the player found another valid route. On-screen text carries the full instruction.

### B · On Demand

On Demand gives the normal briefing, goal marks, and status. Coaching appears only after using the **Hint** bulb button or its keyboard action. The first request points out the constraint relevant to the current pose, such as “Watch the trailer's inner wheels at the short wall.” A follow-up request can suggest a next movement or show a brief footprint preview at the same point in the attempt. The next request after a material reposition reads the new pose. Use a dismissible text card, an accessible name for the bulb, and the same visual language as Guided. Avoid automatically opening a hint because a player waited or touched something.

A bulb hint should help a player make a decision from a plausible stuck pose. Provide a useful observation even when the current position is far from the intended setup. If the player chooses to hide the hint, return focus to the control or previously focused menu element without applying driving input.

### C · Solo

Solo has objective instructions, legal boundaries, persistent controls, contact feedback, and completion feedback. It removes the coach, bulb, steering overlays, and recovery suggestions. Use a layout with a new landmark, different decorative vehicles, and at least one changed spatial relationship, such as arriving from the opposite side, a deeper setup area with a different obstruction, or a bend that opens onto a shorter exit. The same governing maneuver must still unlock a clean route.

A later family can combine two learned skills in Solo after both have been introduced. A sudden drop in success is a prompt to inspect the layout and the teaching order. Variants should first get harder by changing what the player must read, then by tightening measured margins after the clean route is verified.

## Driving, controls, and camera

### Vehicle behavior

Use dependable low-speed behavior on flat or nearly flat surfaces. Shallow visual grades keep the standard stopping and movement model, while steeper terrain belongs beyond the playable edge. Steering angle ramps in and returns toward center when released. The player can steer while stopped and see the front wheels turn before moving. Forward and reverse each start gently, with reverse capped below forward and the precision input limiting either direction to a crawl. Releasing movement slows the vehicle to a stop quickly. Brake is a stronger stop and takes priority over all direction inputs. Direction changes decelerate through zero before moving again, with a fresh input required after a simultaneous-direction conflict.

- **Car** responds quickly and makes compact corrections. Make the wheelbase easy to read from the silhouette and give the player understandable references around front swing and the rear axle.
- **SUV** has wider shoulders, more overhang, and a longer turning envelope. Keep the input timing familiar and let its physical scale change the planning. Represent clearance from pillars, adjacent cars, and overhead structures with visible edges and consistent geometry. Height and apparent blind zones can be part of the level design while overhead framing keeps the relevant space visible to the player.
- **Truck + trailer** uses a rigid tow vehicle and one articulated trailer. The tow unit, hitch, and trailer each need readable positions. During forward turns, the trailer wheels trace a tighter path than the tow unit. While reversing, trailer angle can grow quickly if the initial correction is held too long. A straight pull-forward is a normal recovery. Show a clear mechanical articulation limit, stop further travel into it, and allow forward recovery. Start on an aligned rig and introduce offset starting angles after the first backing jobs.

### Input

- **Keyboard defaults.** WASD or arrow keys steer and move. `Space` brakes, `Shift` enables precision speed while held, `H` requests an on-demand hint where available, and `Esc` pauses. A player should be able to use menus and dismiss overlays using keyboard focus, `Enter` or `Space`, and `Esc`. Suppress page scrolling for driving keys only when gameplay owns focus.
- **Touch.** Place left and right steering under one thumb and clearly distinguished Forward, Reverse, and Brake under the other. Controls must accept simultaneous steering and movement touches. Offer precision speed as a visible toggle and support swapping sides. Pause and Hint sit clear of the driving controls. Reserve thumb areas and device safe areas before framing the scene. A released, canceled, or lost pointer clears its action promptly. [W3C Pointer Events](https://www.w3.org/TR/pointerevents3/)
- **Pause and focus.** Pointer cancellation or lost capture releases the affected touch action. Manual pause, a hidden tab, focus loss, an unusable viewport, or a modal interruption clears all held input and brings velocity to zero while preserving pose and job step. Restore any prior menu or overlay when the interruption ends. Resume driving requires an explicit action where play was paused and a fresh movement input afterward. Clicking Resume, Retry, or Hint must never move the vehicle.

### Camera and HUD

Use a fixed-heading, near-overhead camera with enough perspective to read height and front versus rear. Keep the vehicle's relationship to the world stable across forward and reverse. Pan smoothly only when needed to keep the rig and the current decision in frame. Favor an authored wider view for a truck and let the important approach area remain on screen before the player commits. Provide a simple stopped-state **Overview** where a long job needs additional layout context. Restore the driving view to a predictable position before accepting input.

Vehicle bodywork, wheels, ground shadow, and minimal space markers should make the near corner obvious. Use cutaway or transparent treatments for roofs, canopy fronts, and high walls that block the overhead view. Show their ground extents if the obstruction still collides. Height hazards need both a clearance marking and a faithful physical envelope. No essential hazard should appear solely through a camera effect or quality preset.

During driving, keep the HUD to the objective, direction and stop state, Pause, touch controls where applicable, and assistance relevant to the selected scenario. Keep the bay and obstacles exposed behind guidance. Separate transient notices such as “Trailer outside bay” from persistent requirements such as “Stop inside both markings.” Indicate keyboard focus, active braking, and precision mode with more than a color change. Reduced motion can reduce camera easing, transitions, and replay movement while leaving position and outcome feedback intact.

### Landscape requirement

Every driving job requires a usable landscape viewport. On mobile, request fullscreen and landscape orientation after a deliberate player action where the browser permits it. Browser and platform rules can prevent orientation locking even with fullscreen. Enforce the requirement inside the game in every case. Portrait on entry shows a rotate-device prompt before gameplay. If the viewport turns portrait mid-job, freeze the simulation, clear inputs, and hold the current attempt. Returning to usable landscape restores the scene and offers **Resume**. Menus, options, and the rotate prompt should remain legible in portrait. [W3C Screen Orientation specification](https://w3c.github.io/screen-orientation/)

Use the actual playable viewport dimensions after accounting for browser chrome, safe areas, and any split-screen display. Treat a very short or narrow landscape window as too small for driving when important marks and controls cannot fit. Suspend and restore a live attempt using the same rules as portrait, with a prompt appropriate to the available space. Offer a clear way back to the menu. Model loading may finish while a rotate prompt is open, but briefing and drive input must remain gated. Test both landscape directions, address-bar reflow, declining fullscreen, leaving fullscreen mid-job, system rotation lock, interruption by another app, and quick rotations while a finger is held down.

## Save and resume

Store settings, scenario completion, clean completion, and the last selection locally under stable scenario IDs. Record an objective completion as soon as it is awarded and before the player leaves the result screen. A live attempt can be retained while paused in the open page. Reloading the page returns to the last scenario selection, with a fresh attempt required. Close or reload may interrupt an in-progress job, so progress copy should describe exactly what was saved.

Start with device-local play. The game menu continues to work when storage is unavailable, with a short notice that settings or progress may only last until the tab closes. Keep save data versioned so updated labels and scenery can preserve earned progress. A changed goal that genuinely replaces a scenario can get a new ID and a deliberate migration decision. Completion does not require signing in.

## Roadmap

The stages below describe future work and have exit criteria so scope and sequencing can change based on evidence.

### 0 · Settle the design decisions

Confirm the car-to-truck difficulty curve, the product meaning of Clean, and whether the target phone control layout fits both two-thumb use and required accessibility features. Use reverse-entry parallel for the car (C04), backing out beside a pillar for SUV (S02), and straight reverse alignment for truck + trailer (T04) as the slice anchors. Define the initial support matrix and identify one representative lower-tier mobile device. The phase is ready when each anchor has a clear objective, one intended lesson, three variant briefs, a clean route hypothesis, and criteria for measuring the playtest.

### 1 · Prove the driving feel in test maps

Prototype low-speed steering, stopping, forward and reverse, collision recovery, and goal checks on simple test geometry. Add the fixed overhead view and the three handling classes before investing in scenery. Prove touch and keyboard can make the same small corrections. Then check rig articulation, off-tracking, reversing, and forward recovery from a steep hitch angle. Move on when each class has a repeatable clean reference route, the player can disengage from contact, and all pause or focus interruptions neutralize input.

### 2 · Build a polished vertical slice

Build the three anchor families as nine distinct scenarios and open each anchor's Guided scenario in the slice-only menu. Connect the main menu, graphics and mute settings, loading, pause, results, and local progress. Produce examples of shared modular props and multiple distinct vehicle models. Establish a production art style and test the loading lifecycle on the target mobile device, including orientation fallback, rapid scenario changes, retry, and returning to the menu. The slice passes when a first-time player opens a link, completes Guided, requests a relevant bulb hint, and completes an unfamiliar Solo scenario with either keyboard or touch. Verify contact recovery on one attempt and Clean on a separate fully restarted attempt.

### 3 · Build the core campaign

Author seven maneuver families per class, including one slice family in each class, for a 63-scenario milestone. Bring in the normal campaign unlocks here. Prioritize foundational maneuvers and the early lessons that later jobs assume. Work in complete family sets so guidance, hinting, and Solo transfer can be tested together. Keep the visual kits reusable and the layouts independent. The milestone passes when each class has a coherent learning arc, every cleared variant records independently, and the team has verified a clean reference route through every scenario on supported input types.

### 4 · Complete the proposed campaign

Add the final three families per class to reach 90 scenarios. Use these for advanced turns, combined skills, tricky departures, and deliberately authored changes between parking and return. Check that newly introduced concepts are taught at the right point in the campaign. The campaign is ready for release testing when each family has three distinct settings, vehicles, and layouts. Playtesters can identify what they learned in Guided and apply it in Solo. Contacts and retries in later jobs can be traced to readable maneuver constraints.

### 5 · Verify and prepare release

Run the full campaign and browser matrix. Verify per-scenario downloads, memory behavior across repeated switches, both landscape directions, keyboard and touch, interrupted downloads, missing saves, high contrast, lower graphics, the credits manifest, and all completion paths. Tune based on players getting stuck, especially around low-speed steering, bulb wording, trailer setup, and touch framing. Release when the hosted game can be opened directly and played through on the supported targets, every scenario has a verified clean route, and performance and asset license checks pass.

### 6 · Expand the curbside campaign

Use the parallel-parking catalog during core playtests to vary cross-street width, approach space, neighbor geometry, and departure blockers independently. After the core is validated, prototype three additional families around restricted aisle width, recovery from an authored bad pose, and leaving a boxed-in or changed curb. Prioritize a mirrored layout and a rig-specific recovery if they teach a distinct decision. Each accepted family needs three fresh scenarios, original scenery and vehicles, a repeatable clean finish, and evidence that players can transfer the lesson. [Shortlist and authoring checks](parallel-parking.md#how-to-choose-what-to-build-later)

# Boeing 707 over the French Alps

A flyable external-view simulator built with React Three Fiber and Three.js. The supplied `boeing_707.glb` remains intact. The aircraft uses a fictional Alpine livery.

![Boeing 707 over Courchevel](flight-preview.jpg)

## Running it

From the project folder, run `npm ci` once and `npm run dev`. Open the local URL Vite prints. The app loads around 51 MB of local scenery and model data. It needs a browser with WebGL 2 and works best with hardware acceleration. Settings includes a Performance mode that reduces resolution and hides instanced trees.

Use **Space** or **Fly** to begin. The opening orbit moves behind the plane when flight starts. Drag the scene to orbit manually, scroll to zoom, or use **C** to switch between Chase, Orbit, Wing and Flyby. Audio is muted initially. The sound button enables synthesized engine, airflow, touchdown and impact sounds.

## Starting points

| Key | Flight |
| --- | --- |
| 1 | Airborne near Courchevel, in a gentle right turn |
| 2 | Chambéry runway 36, stopped with 20° flaps |
| 3 | Chambéry runway 18, trimmed on final with gear down and 40° flaps |
| 4 | Courchevel runway 22, approaching the uphill strip |
| 5 | Lac du Bourget, set up for a gear-up water landing |

The aircraft selector in the upper left loads any of these. Courchevel is an extreme challenge in a 707. Use Chambéry for takeoff and landing practice.

**Try a takeoff** with 2. Hold W until full power. This releases the parking brake. At around 140 kt, gently hold the down arrow to raise the nose, easing off as the aircraft climbs. Press G after liftoff and retract the flaps in steps with V as speed builds. Small corrections work best.

**Try a landing** with 3. Start with Space and let the airplane follow its initial trim down toward the runway. The radio altitude (RA) readout shows approximate wheel clearance. At about 25–30 ft, bring the throttle to idle with S and briefly pull back with the down arrow. After main-wheel contact, deploy the speed brakes with X and hold B. The touchdown report shows main-gear contact speed in ft/min.

**Try a water landing** with 5, then Space. Leave the controls neutral for a gentle ditching about ten seconds into the flight. Drag to the side to see the engines meet the waves, throw spray and leave a foamy wake. Reset with R and try lowering the gear or banking before contact to see how the loads change.

![707 touching down on Lac du Bourget](docs/impacts/water.jpg)

These are instructions for this simulation only. It uses estimated aerodynamic coefficients, mass, inertia and damage limits. It is unsuitable for real aircraft training or navigation.

## Controls

| Input | Action |
| --- | --- |
| Up / Down | Push the nose down / pull the nose up |
| Left / Right or A / D | Roll left / right |
| Q / E | Rudder and nose-wheel steering |
| W / S | Raise / lower throttle |
| [ / ] | Trim nose down / up |
| G | Extend or retract gear, subject to weight-on-wheels interlock |
| F / V | Extend / retract flaps one step |
| X | Speed brakes |
| B | Hold wheel brakes |
| L / T | Toggle parking brake / reverse thrust on the ground |
| C / H | Change camera / hide or restore instruments |
| M / K | Navigation map / controls |
| P / R | Pause or resume / reset the current start |

The upper compass is aircraft heading, including in orbit view. IAS is indicated airspeed, GS is ground speed, ALT is altitude above sea level, and VS is vertical speed. The map is north-up. Opening a dialog suspends simulation. Simple touch controls are available on coarse-pointer devices. Keyboard gives access to all systems.

## How it works

- `src/flight.ts` advances translation and quaternion attitude at 120 Hz. Local airflow, angle of attack, sideslip, density, flap geometry, thrust, stall and drag affect the forces and moments. The three gear assemblies use individual suspension, rolling inertia, friction-limited slip, brakes and overload limits. The main tyres on each truck share one contact patch.
- `src/structure.ts` divides the 707 into 28 sections. Each of the 27 seams has four attachment points that can yield independently. Compression, shear and stretching change the rest shape permanently. A seam tears through when all four attachments fail. The model approximates metal deformation and has predefined fracture locations in `src/cuts.json`.
- `src/crash.ts` takes over on airframe contact, gear collapse or sustained overload. Each section inherits the aircraft's velocity and rotation. At 240 Hz the solver transfers impulses between connected sections and resolves contacts with terrain, obstacles and separated pieces. A detached wing can hit the ground again, bend and lose an engine. A wing that remains partly attached can still produce lift. Damage follows the initial conditions and controls at each simulation tick.
- `src/plane.ts` blends the skin across intact seams, dents it at impact points and exposes internal ribs at breaks. It also paints the livery and animates the gear and control surfaces. `src/effects.ts` handles smoke, ignition, sparks, dust, spray, tyre puffs and Web Audio. Particle scatter is cosmetic.
- `src/world.ts` and `src/terrain.ts` use a common elevation grid with local runway grading. The regional patch covers roughly 110 × 82 km, with higher-resolution aerial photos around the airports. Near the boundary the simulator pauses and offers new starts. Aprons, buildings, runway profiles, markings and parked planes are simplified. Buildings and parked jets have approximate collision volumes. Weather is static.
- Surface response depends on local slope, airport pavement and a map estimated from imagery and elevation. Grass and woodland allow the aircraft to dig in, and rock resists penetration.
- `src/water.ts` draws moving waves, wind ripples and foam. Standard and High quality reflect the scene on nearby water. Performance mode uses sky reflections. The renderer and physics share lake masks, elevations and wave heights. Each immersed section contributes buoyancy, drag, planing lift and impact loads. A gentle ditching can leave the hull floating. Engines lose thrust as they fill with water and detached engines can sink. The model uses estimated coefficients and omits detailed flooding and lakebed depths.
- `python scripts/surfaces.py` rebuilds `public/land.bin` and `src/lakes.json` from the bundled imagery and terrain grid. It identifies 16 large, mostly level water areas. Shorelines are approximate at the grid's 27 m resolution. Small ponds and rivers can still appear as aerial imagery.
- `src/Hud.tsx` and `src/sim.ts` handle instruments, controls and presets. There is no cockpit view.

## Impact examples

These frames were captured in the running simulator with the gear retracted. Speeds are the initial forward and downward velocities in each test.

| Runway slide | Banked hillside strike | Nose-first impact |
| --- | --- | --- |
| ![707 sliding on the runway with the wings still attached](docs/impacts/slide.jpg) | ![Right wing sheared partway along the span on a hillside](docs/impacts/hillside.jpg) | ![Detached nose and engines sliding ahead of the folded fuselage](docs/impacts/nose.jpg) |
| 71 m/s forward, 2 m/s down, wings level | 88 m/s forward, 10 m/s down, 30° right bank | 86 m/s forward, 62 m/s down, 35° nose down |

## Tests and assets

- `npm test` covers flight, gear, normal landings, hard touchdowns, water landings, flotation, sliding, mirrored obstacle strikes, nose-first breakup, terrain response and reset. It also repeats land and water crashes and compares every section's position, rotation, velocity and attachment wear.
- `npm run build` type-checks and builds the static app in `dist`. Serve that directory at the web root or run `npm run preview`.
- `npm run test:browser` drives local Chrome with Playwright while the dev server is running. Set `TEST_URL` to check another server, including a production preview.
- Runtime assets are included in `public`. No API key or terrain streaming is needed. The optional preprocessing scripts use Python 3.13 with NumPy, SciPy, Pillow and Requests. Run `python scripts/plane.py` to regenerate the aircraft from this exact GLB. The script separates the welded material meshes and omits dense compressor internals and duplicate internal faces. Run `python scripts/terrain.py` only to refresh the terrain tiles. It uses the network and caches tiles locally.

See [asset credits and sources](public/credits.txt) for the CC BY model, imagery, elevation data, airport chart references and sky panorama.

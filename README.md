# Crash Flight Sim

Fly a Boeing 707 or a Cessna 172 over the French or Swiss Alps. Both aircraft use plain white paint, separate component materials and the same soft-body damage solver. The simulator uses React Three Fiber and Three.js.

![Free Flight setup with a Boeing 707 ready for takeoff and a Cessna 172 marked across the runway at Chambéry](flight-preview.jpg)

## Running it

From the project folder, run `npm ci` once and `npm run dev`. Open the local URL Vite prints. The simulator needs a browser with WebGL 2 and works best with hardware acceleration. For offline use, run `npm run build` and `npm run preview`, then open the preview URL. The development server does not install a service worker.

The simulator opens on the main menu. Choose **Free Flight** for a takeoff or final approach, **Normal Flight** for a guided trip between airports, or **Scenarios** for a preset airborne start. Select your aircraft and press **Start flight** once. The simulation begins immediately.

The menu camera follows the selected aircraft over the Alps. Enable sound to hear the engines at a lower volume in the menu. Your device’s reduced motion setting keeps the preview still.

For Switzerland, choose Samedan · Engadin (LSZS) in **Normal Flight** or **Free Flight**, or choose **Scenarios → Engadin valley**. The first selection loads 31.7 MB of scenery if you haven't already saved it. The French and Swiss maps are separate. Normal Flight connects them through a marked gate.

![Cessna 172 flying southwest above the Inn toward Samedan and runway 21](docs/samedan.jpg)

Scenery ©swisstopo. Contains modified Copernicus Sentinel data 2025.

Click the pause button in the upper left or press **P** to resume or reset the current flight, view controls, adjust settings or return to the main menu. To change aircraft, flight mode, start position or scenario, choose **Main menu**.

The upper-left buttons control pause, camera and sound. Click the camera or press **C** to cycle through Chase, Cockpit, Orbit, Wing and Flyby. Outside the aircraft, drag the scene to orbit manually and scroll to zoom. Audio starts muted on first use. The sound button enables synthesized engine, airflow, touchdown and impact sounds.

## Install and fly offline

Choose **Install game** from the main menu to open the browser's install prompt or see instructions for your device. You can choose a mode and aircraft while the scenery loads. The live 3D preview replaces the still image when the scene is ready.

Open **Downloads** from the menu or **Manage downloads** in Settings. Wait for **Ready for offline flight** before disconnecting. The French Alps pack includes both aircraft and the scenery used by the menu. All flights need it. Choose **Save** next to Swiss Alps before flying to or from Samedan offline.

| Pack | Saved files | Transfer with Brotli for binary data |
| --- | ---: | ---: |
| French Alps and both aircraft | 51.8 MB | 31.7 MB |
| Swiss Alps | 31.7 MB | 26.2 MB |

Progress measures file bytes after decompression. **Retry scenery** reuses complete files and downloads the missing or damaged files. Removing a pack clears its saved files. A map already loaded in memory remains usable until you close the game. After removing the base pack, use **Downloads** to restore it. Browsers can reclaim site storage, so check saved maps before going offline.

The game remembers your aircraft, volume, mute, camera shake, render mode and battery saver on this device. **Adaptive** adjusts resolution during play and is the default on touch devices. **Performance** reduces resolution and hides trees. Large textures load at up to 2048 pixels on the longest side in Performance, on touch devices in Adaptive, or when the device reports 4 GB of memory or less. Reload to apply a change to texture size. **Battery saver** limits rendering to 30 FPS while preserving the physics timestep.

The simulator requests a screen wake lock during flight when supported. Switching apps pauses the flight. If the graphics context is lost, wait for the 3D view to return and choose **Resume flight**. Game updates appear in the main menu. Choose **Update game** to reload there.

### Production hosting

Serve the contents of `dist` at the origin root over HTTPS. Keep `/sw.js` and `/index.html` revalidatable. The build writes Brotli sidecars next to the original `.bin` files. The preview server negotiates them automatically. Configure your host to serve the matching `.bin.br` for a `.bin` request when the client accepts Brotli, with `Content-Encoding: br`, `Content-Type: application/octet-stream` and `Vary: Accept-Encoding`. Keep the original files for other clients. The game works without this optimization.

The service worker caches the menu, renderer, fonts, icons and previews. Map and aircraft files use individual SHA-256 revisions, so a code-only release keeps existing downloads. Preserve query strings and serve the original file bytes after HTTP decoding. Automatic image conversion changes the checksums.

## Cockpit view

Press **I** to move into the left seat or return to Chase. Drag on the windshield or panel to look around. Scroll to inspect the instruments. Double-click the scene or tap the frame icon beside the sound button to look forward and reset zoom. Resetting a flight keeps you in the cockpit. An airframe failure switches to Chase.

| Cessna 172 | Boeing 707 |
| --- | --- |
| ![Cessna 172 cockpit in the Alps](docs/cockpit-172.jpg) | ![Boeing 707 flight deck over the Alps](docs/cockpit-707.jpg) |

In both aircraft, the yokes follow the keyboard or touch joystick. They turn with roll, pull back when you raise the nose and move forward when you lower it. Release the controls to center both yokes.

The blue-and-brown attitude indicator shows pitch and bank. Look to its left for indicated airspeed and to its right for altitude in feet. Heading and vertical speed are below. The radio frequencies and switches are decorative.

The Cessna retains its original cockpit and fixed gear. Its black throttle knob moves as you adjust power. The 707 has four throttle levers and a landing gear handle. Its three green lights indicate which wheels are down and intact. Engine readings are estimates based on power and engine health. The bearing pointer and the 707's distance readout track the nearest simulator airport.

## Normal Flight

Choose a departure airport and takeoff runway, then choose the destination and landing runway independently. The chart shows the track and the distance you'll fly. The Cessna 172 is selected by default. Try a circuit at Chambéry first.

![Normal Flight setup with Chambéry 36 and Samedan 21 selected on the two maps](docs/normal-flight.jpg)

| Departure | Destination | Route |
| --- | --- | --- |
| Chambéry 36 | Chambéry 36 | Fly a circuit back to the same runway end |
| Chambéry 36 | Chambéry 18 | Turn around over the lake and land in the opposite direction |
| Courchevel 04 | Chambéry 36 | Follow the French valleys |
| Courchevel 04 | Samedan 21 | Leave France to the east and enter the Engadin |
| Samedan 21 | Courchevel 22 | Leave the Engadin to the west and return to France |

Fly through the bright green brackets in order. Fainter brackets show the next turn. If you miss a gate, circle back. Press **M** for the next gate's heading and altitude. After the last gate, touch down on the runway in the selected direction. **R** restarts the whole route at your original departure airport.

On flights between maps, fly through the dark green **END** gate near the edge of the first map. A loading screen shows your destination and runway while the flight pauses. You resume in the air on the other map with the same speed, heading and aircraft settings. The distance counter excludes the jump between maps. Reaching an unmarked edge still pauses the flight.

| Leaving the French Alps | Loading the Engadin |
| --- | --- |
| ![Cessna approaching the END gate for Samedan](docs/end-gate.jpg) | ![Loading screen showing Samedan runway 21](docs/map-transfer.jpg) |

Courchevel's short runway and surrounding ridges make some combinations experimental, especially uphill departures on 22 and flights in the 707. Try departing downhill on 04 and landing uphill on 22.

## Free Flight

Use **Next** to advance through setup. **Back** or **Esc** returns one step and keeps your choices.

1. **Your aircraft** — Choose the Boeing 707 or Cessna 172.
2. **Airport** — Pick Chambéry, Courchevel or Samedan.
3. **Flight start** — Choose **Takeoff** from a runway, taxiway or parking stand, or **Final Approach** toward either end of the runway. Select your position on the chart or with the buttons.
4. **Runway obstacle** — Leave **No obstacle** selected for a clear runway, or choose either aircraft to park across the centerline at the runway midpoint. The chart marks the parked plane in red. Press **Start flight** to fly.

The parked plane stays still until impact. **R** restores the same setup, including the parked plane. A new Free Flight starts with a clear runway.

**Final Approach** starts you in the air with full flaps and the gear down. The ridge behind Courchevel 04 requires a short, steep descent. Try Chambéry first for a gentler approach.

| Airport | Runway ends | Taxiways | Parking |
| --- | --- | --- | --- |
| Chambéry (LFLB) | 36 north or 18 south | A1 near 36 or A2 near 18 | Stand 01 north or 02 south |
| Courchevel (LFLJ) | 04 downhill or 22 uphill | A east or B west | Stand 01 east or 02 west |
| Samedan (LSZS) | 03 northeast or 21 southwest | A main apron or B east midfield | Stand 01 south or 02 north |

The orange marker shows your start and heading. The chart rotates to fit the runway. The north arrow shows its orientation. Taxiway and stand names describe the simplified simulator scenery.

At Samedan the 1,840 m runway slopes gently down toward the northeast. Runway 21 has a displaced landing threshold. From either stand, turn right along the apron and take the west connector to the runway. The markings in this region come from the aerial photos.

Runway starts have takeoff flaps set. Taxiway and parking starts have flaps retracted. Add a little power with **W** to release the parking brake, steer with **Q / E**, reduce power with **S** and brake with **B**. Follow the yellow lines and the north-up moving map. Set flaps with **F** before takeoff.

For an easier departure, try either end of Chambéry’s 2,020 m runway. Courchevel has just 537 m of runway and a steep slope. Try the Cessna on 04. The uphill 22 start and the 707 at Courchevel are available for experiments.

## Scenarios

Choose **Scenarios** from the main menu for any of these airborne starts.

| Flight | Starting position |
| --- | --- |
| Alpine flight | Airborne near Courchevel, in a gentle right turn |
| Water landing | Lac du Bourget, set up for a water landing |
| Engadin valley | Above the Inn valley, heading southwest toward Samedan |

Press **R** to restart the same flight with the same aircraft. The Cessna has fixed gear, a single propeller and up to 30° of flaps. Gear retraction, reverse thrust and speed brakes are available on the 707 only.

**Try a takeoff** in either aircraft from **Chambéry → Takeoff → Runway 36 → No obstacle**. Hold W until full power. This releases the parking brake. At around 55 kt in the Cessna or 140 kt in the 707, gently hold the down arrow to raise the nose, easing off as the aircraft climbs. In the 707, press G after liftoff. Retract the flaps in steps with V as speed builds.

**Try a landing in the 707** with **Chambéry → Final Approach → Runway 18 → No obstacle**. Let the airplane follow its initial trim down toward the runway. The radio altitude (RA) readout shows approximate wheel clearance. At about 25–30 ft, bring the throttle to idle with S and briefly pull back with the down arrow. After main-wheel contact, deploy the speed brakes with X and hold B. The touchdown report shows main-gear contact speed in ft/min.

Select **Water landing**. Leave the controls neutral to reach the lake about ten seconds into the flight. The Cessna’s fixed gear can catch on the water and collapse. In the 707, reset with R and try lowering the gear or banking before contact to see how the loads change.

![707 touching down on Lac du Bourget](docs/impacts/water.jpg)

These are instructions for this simulation only. It uses estimated aerodynamic coefficients, mass, inertia and damage limits. It is unsuitable for real aircraft training or navigation.

## Controls

On a phone or tablet, you can fly in portrait or landscape.

- **Left joystick** — Move left or right to roll. Pull down to raise the nose or push up to lower it. Release to center the stick.
- **Right slider** — Drag the white knob up or down to set power. Drag it sideways for rudder or nose-wheel steering. Release to center the rudder and keep your throttle setting.
- **Bottom bar** — Hold **Brake** to apply the wheel brakes. Tap **Flaps** to extend in steps and tap once more at full extension to retract. Tap **Gear** to raise or lower the 707's wheels in flight.

### Keyboard and mouse

| Input | Action |
| --- | --- |
| Up / Down | Push the nose down / pull the nose up |
| Left / Right or A / D | Roll left / right |
| Q / E | Rudder and nose-wheel steering |
| W / S or drag the THR percentage | Raise / lower throttle |
| [ / ] | Trim nose down / up |
| G | Extend or retract gear, subject to weight-on-wheels interlock |
| F / V | Extend / retract flaps one step |
| X | Speed brakes |
| B | Hold wheel brakes |
| L / T | Toggle parking brake / reverse thrust on the ground |
| C / H | Change camera / hide or restore instruments |
| I | Switch between cockpit and chase |
| Drag / scroll / double-click | Look around / zoom / recenter in the cockpit |
| M / K | Navigation map / controls |
| P / R | Pause or resume / reset the current start |

The compass shows aircraft heading, including in orbit view. The side scales show indicated airspeed (IAS) and altitude above sea level (ALT). The bottom bar shows ground speed (GS), vertical speed (VS) and radio altitude (RA) above the surface. On desktop it also includes the throttle percentage. Select the north-up map in the upper right to expand it. Opening a dialog suspends simulation.

## How it works

- `src/flight.ts` advances translation and quaternion attitude at 120 Hz. Local airflow, angle of attack, sideslip, density, flap geometry, thrust, stall and drag affect the forces and moments. The three gear assemblies use individual suspension, rolling inertia, friction-limited slip, brakes and overload limits. The main tyres on each truck share one contact patch.
- `src/structure.ts` divides the 707 into 28 sections and the Cessna into 22. Each seam has four attachment points that can yield independently. Compression, shear and stretching change the rest shape permanently. A seam tears through when all four attachments fail. The two meshes use the fracture locations in `src/cuts.json` and `src/172-cuts.json`.
- `src/crash.ts` takes over on airframe contact, gear collapse or sustained overload. Each section inherits the aircraft's velocity and rotation. At 240 Hz the solver transfers impulses between connected sections and resolves contacts with terrain, obstacles and separated pieces. A detached wing can hit the ground again, bend and lose an engine. A wing that remains partly attached can still produce lift. Damage follows the initial conditions and controls at each simulation tick.
- `src/airport.ts` parks Cessnas at Courchevel and both aircraft types at Chambéry. Each stays idle until an aircraft or a loose part hits it. The solver transfers equal and opposite impulses through the sections in contact. Both aircraft can move, dent and break apart. Resetting the flight restores all parked aircraft.
- `src/plane.ts` blends the skin across intact seams, dents it at impact points and leaves torn sections open. It also animates the gear, propeller and control surfaces. Each damaged aircraft has its own deformation and scorch marks. `src/effects.ts` handles smoke, ignition, sparks, dust, spray, tyre puffs and Web Audio. Particle scatter is cosmetic.
- `src/world.ts` and `src/terrain.ts` share elevation data with local runway grading. The French map covers roughly 110 × 82 km. The Swiss map covers about 61 × 61 km. Near either boundary the simulator pauses so you can reset the current flight or return to the main menu. Buildings use approximate collision boxes and aircraft use contact spheres per section. Weather is static.
- In the Engadin, Sentinel-2 satellite imagery covers the region. SWISSIMAGE aerial photos cover 16 × 16 km around LSZS, with 25 cm pixels on the airfield. The terrain combines Mapzen heights with a 5 m grid derived from swissALTI3D near the airport. The runway grade follows a fit to the surveyed centreline. Headings use Swiss grid north. `src/samedan.ts` renders 1,232 simplified swissBUILDINGS3D footprints as one box each. All windows, doors, signs and roof details are textures. Larger lakes use water contact physics and retain the photographed surface.
- Surface response depends on local slope, airport pavement and a map estimated from imagery and elevation. Grass and woodland allow the aircraft to dig in, and rock resists penetration.
- `src/water.ts` draws moving waves, wind ripples and foam. Standard and High quality reflect the scene on nearby water. Performance mode uses sky reflections. The renderer and physics share lake masks, elevations and wave heights. Each immersed section contributes buoyancy, drag, planing lift and impact loads. A gentle ditching can leave the hull floating. Engines lose thrust as they fill with water and detached engines can sink. The model uses estimated coefficients and omits detailed flooding and lakebed depths.
- `python scripts/surfaces.py` rebuilds `public/land.bin` and `src/lakes.json` from the bundled imagery and terrain grid. It identifies 16 large, mostly level water areas. Shorelines are approximate at the grid's 27 m resolution. Small ponds and rivers can still appear as aerial imagery.
- `src/Hud.tsx`, `src/TouchControls.tsx` and `src/sim.ts` handle instruments, controls and presets. `src/cockpit/` draws live instruments into a single panel texture per aircraft. The Cessna uses its original recessed dial faces. The 707 panel, glare shield, floor and rear wall follow cross-sections of its nose mesh. Its reflective glazing uses the original window triangles. A second camera pass draws the same aircraft at close range without changing the terrain's depth precision.
- `src/lens.ts` darkens the upper edge of the scene and adds a lens flare when the sun is in view. In **Alpine flight**, drag up and left on the scenery to orbit below the aircraft and look toward the sun.

## Impact examples

These frames were captured in the running simulator with the gear retracted. Speeds are the initial forward and downward velocities in each test.

| Runway slide | Banked hillside strike | Nose-first impact |
| --- | --- | --- |
| ![707 sliding on the runway with the wings still attached](docs/impacts/slide.jpg) | ![Right wing sheared partway along the span on a hillside](docs/impacts/hillside.jpg) | ![Detached nose and engines sliding ahead of the folded fuselage](docs/impacts/nose.jpg) |
| 71 m/s forward, 2 m/s down, wings level | 88 m/s forward, 10 m/s down, 30° right bank | 86 m/s forward, 62 m/s down, 35° nose down |

## Tests and assets

- `npm test` checks all 36 Normal Flight routes for gate order, terrain clearance, map transfers, distance and landing direction. It also covers all six Free Flight approach directions, ground starts and resets for both aircraft at all 18 positions, takeoffs, flight, gear, normal landings, hard touchdowns, water landings, flotation, sliding, mirrored obstacle strikes, nose-first breakup and terrain response. It repeats land and water crashes and compares every section's position, rotation, velocity and attachment wear.
- `npm run build` type-checks and builds the static app in `dist`. Serve that directory at the web root or run `npm run preview`.
- `npm run test:pwa` runs against the latest production build with a temporary Chrome profile and preview server. It exercises installation criteria, retry, compressed transfer, offline launch and flight, preferences, map removal, graphics recovery and updates.
- `npm run test:browser` drives local Chrome with Playwright while the dev server is running. It checks keyboard and touch input, simultaneous gestures, interrupted touches and rotation between portrait and landscape. Set `TEST_URL` to check another server, including a production preview.
- Runtime assets are included in `public`. No API key or terrain streaming is needed. The optional preprocessing scripts use Python 3.13 with NumPy, SciPy, Pillow and Requests. Run `python scripts/plane.py` to regenerate both aircraft from `boeing_707.glb` and `cessna_172_wip.glb`. It leaves the source files intact. Run `python scripts/terrain.py` only to refresh the terrain tiles. It uses the network and caches tiles locally.

To rebuild just the Swiss map, install pyproj and Shapely alongside the preprocessing dependencies and run `python scripts/engadin.py`. The script downloads source tiles to `.cache`, then exports the photos, elevation grids, surface classes and simplified building footprints.

See [asset credits and sources](public/credits.txt) for the aircraft, imagery, elevation data, airport chart references and sky panorama. Swiss scenery ©swisstopo. Contains modified Copernicus Sentinel data 2025.

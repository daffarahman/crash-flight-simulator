# Crash Flight Sim

Fly nine jets and the Zezna 172 over the Canary Islands or the French and Swiss Alps. All ten aircraft use plain white paint, separate component materials and the same soft-body damage solver. The simulator uses React Three Fiber and Three.js.

![Normal flight, Free flight and Scenarios above the Ambaing 757 with the aircraft strip along the bottom](flight-preview.jpg)

## Running it

From the project folder, run `npm ci` once and `npm run dev`. Open the local URL Vite prints. The simulator needs a browser with WebGL 2 and works best with hardware acceleration. For offline use, run `npm run build` and `npm run preview`, then open the preview URL. The development server does not install a service worker.

On localhost, `npm run dev` starts as **Local pilot** when `VITE_GAME_API_ORIGIN` is empty. You can fly every aircraft and route without Google or a backend. Open **Menu → Profile** and choose **Switch to guest** to test the guest limits. The tab remembers your choice across reloads. Choose **Menu → Profile → Switch to local pilot** to restore full access. Switching profiles resets flight setup and keeps downloaded files.

Guests fly the **Zezna 172 at Samedan (LSZS)**. Fly a circuit using either end of the runway, choose any local **Free flight** start or fly the **Engadin valley** scenario. Sign in to use all nine jets, French and Canary Islands airports, other scenarios and routes between airports. Use the arrows or swipe the aircraft row to browse the fleet from Z to A.

Choose **Normal flight**, **Free flight** or **Scenarios** in the top row. Each choice slides the next step into the same row. Use **Back** or **Esc** to return one step. Available airports appear in color. Locked airports stay gray. The bottom row selects the aircraft for all three modes.

Choose **Menu** at the lower left to replace the aircraft preview with a grid. Open **Profile** for your account and flight stats, **Help** for the flight guide or **Credits** for aircraft and scenery sources. The grid also includes downloads, installation and updates. **Back** or **Esc** returns to the grid. **Close** returns to your flight setup. **Sound** at the lower right toggles audio.

**Menu → Settings** adjusts engine volume, render quality, battery saver and fullscreen where supported. These also work in **Pause → Settings** during a flight, alongside impact camera shake, instrument visibility and touch control mode.

Open **Menu → Profile** to see your stats alongside your pilot details. **Total flight time** counts simulated time airborne in hours, minutes and seconds. Pauses, replays, taxiing and time after a crash are excluded. **Crashes** counts an airframe failure once per flight. **Planes crashed into** counts each aircraft struck directly once per flight, excluding gentle bumps and loose debris. **Favorite airplane** is the model with the most flight starts, including resets. Previews don't count. Ties follow the order of the aircraft strip.

Choose **Time** beside **Start flight** in any mode. Drag the slider to preview the light, set the hour and minute directly, or pick **Sunrise**, **Noon**, **Sunset** or **Night**. Choose **Done** to return to the flight summary. The first flight defaults to 14:30. The selection carries over to later flights in the same session.

Choose **Weather** next to **Time** during flight setup. Weather stays fixed for the flight. Drag **Cloud density** from 0% for clear skies to 100% for overcast. Set the minimum and maximum altitudes between 0 and 12,000 m above sea level in 100 m steps. The panel also shows feet. Moving either limit past the other keeps the layer at least 100 m thick.

For mist on the runway at Samedan, try 95% density from 1,500 to 2,000 m. Changes appear immediately and stay on this device, including offline. **Restore defaults** brings back 50% density from 3,000 to 5,000 m.

Daylight advances in real time from the start you choose. Time keeps moving in Map view, pauses with the flight and stays continuous across scenery transfers. Resetting the flight restores your chosen start time.

The simulator uses a repeating equinox day with a full moon at 46° N in the Alps and 28° N in the Canary Islands. The times are local solar time. The sun crosses the horizon at 06:00 and 18:00, but a ridge can keep a runway in shade longer. The sunrise and sunset presets frame the sun just above the horizon. Runway and taxiway lights, town lights and cabin windows brighten as daylight fades. The landing light comes on automatically near the ground with the gear down.

The Zezna 172 downloads automatically. The simulator generates the sky and clouds locally. Selecting a jet in the aircraft strip or as a runway obstacle downloads that aircraft on first use. You can also save it ahead of time in **Downloads**. Signed-in pilots return to their last selected aircraft. The game checks local files before requesting any missing or damaged data.

The menu always previews your aircraft over Samedan. Changing airports keeps the same 3D view while the flight scenery loads. Select the **LOADING** bar to open **Downloads** for file details. You can keep setting up the flight while you wait. When you switch aircraft, the current plane stays in view until the new model is ready, then fades out as the new one fades in. Enable sound to hear the engines at a lower volume in the menu. Your device’s reduced motion setting keeps the preview still and switches aircraft instantly.

Choose an airport or confirm a scenario to load its map. **Samedan** (LSZS) uses the Swiss Alps. **Chambéry** (LFLB) and **Courchevel** (LFLJ) share the French Alps. The **Canary Islands** share a single scenery pack. A Normal flight between regions loads both maps before takeoff and connects them through a marked gate. You can browse airports and scenarios before downloading any scenery.

### Canary Islands

For a coastal flyby, choose **Scenarios → Canary Islands → Start flight**. You start offshore at Las Palmas de Gran Canaria, heading south toward Gran Canaria Airport. For an island crossing, try **Normal flight → Canary Islands → Tenerife North (Los Rodeos) → Runway 12** and choose **Canary Islands → Gran Canaria (Las Palmas) → Runway 21R** as your destination. Use the arrows or swipe the airport row for more islands.

![Airport picker showing Fuerteventura, Lanzarote and La Palma](docs/canary-airports.jpg)

The 31.4 MB pack covers 600 × 320 km, with at least 58 km of Atlantic beyond the outer islands. Fly between airports without a map transfer. Water landings use the same waves and buoyancy model as the Alpine lakes. The short strips at El Berriel, El Hierro and La Gomera suit the Zezna 172.

![Gran Canaria Airport and the east coast from 4,200 metres over the Atlantic](docs/gran-canaria.jpg)

Scenery derived from Sentinel-2 and PNOA imagery via IGN Spain, CC BY 4.0 scne.es, and Copernicus WorldDEM-30. See [credits](public/credits.txt).

### Flight controls

![Zezna 172 flying southwest above the Inn toward Samedan and runway 21](docs/samedan.jpg)

Scenery ©swisstopo. Contains modified Copernicus Sentinel data 2025.

Click the pause button in the upper left or press **P** to pause. Choose **Help** for the flight guide or **Settings** to adjust the display, sound and controls. Choose **Reset flight** or press **R** to restart with the same setup. Choose **End Flight** to return to the main menu and change aircraft, weather or flight mode. Both actions ask for confirmation. **OK** clears the current replay and continues. **Cancel** or **Esc** keeps the flight and replay.

The upper-left buttons pause the flight and change the camera. Click the camera or press **C** to cycle through **Orbit → Chase → Cockpit → Wing → Flyby → Map → Orbit**. Audio starts muted on first use. The sound button at the upper right toggles engine, airflow, touchdown and impact sounds.

Flights start in **Chase**. The camera trails turns and banks gently, leaving room to see the runway over the tail. Hold the right mouse button and drag to glance around, then release to ease back into Chase at the same zoom. For a lasting angle, drag with the left button or one finger to enter **Orbit**. Scroll or pinch to zoom. Double-click to return to Chase and reset the zoom.

In exterior views the green airspeed, altitude and heading scales stay fixed on screen as you bank, orbit or zoom. The aircraft passes in front of the scales. The winged circle tracks your flight path.

Tap the camera after Flyby to open **Map**. Tap again to switch to Orbit. You can also press **M** to open Map and press **M** again to return to your previous view, including its angle and zoom. You can keep flying with the usual instruments and controls. The full-screen map stays north up, follows the aircraft and adjusts the framing near the scenery edge. It shows the airport chart while taxiing and the surrounding region in flight. In Normal flight, the green line shows your remaining route in the current region.

### Instant replay

Press **J** or choose **Pause → Instant replay** to watch the last 30 seconds of flight. After a crash, you can also tap **Replay** under the pause button. The white mark on the timeline shows when the airframe failed.

Drag the timeline to scrub in either direction. Scrubbing pauses playback. Tap **Play** or press **Space** to continue. Tap **1×** to cycle through half speed, quarter speed, double speed and normal speed. You can change cameras, orbit and zoom while watching.

Use **←** and **→** to jump one second, **,** and **.** to step one frame, or **Home** and **End** to jump to either end. **Exit replay** or **Esc** restores the original view and opens the pause menu. **Resume flight** continues from where you paused. Replay stays in memory and clears when you reset the flight or return to the main menu.

## Install and fly offline

Choose **Menu → Install game** to open the browser's install prompt or see instructions for your device. You can choose a mode and aircraft while the scenery loads. The live 3D preview replaces the still image when the scene is ready.

Open **Menu → Downloads**. Save the Swiss Alps and Zezna 172. Together these files take about 32.6 MB, plus the game itself. Wait for **Ready for offline flight** before disconnecting. Offline launches use guest access at Samedan. French and Canary Islands airports and all nine jets still require an online sign-in.

| Pack | Saved files | Transfer with Brotli for binary data |
| --- | ---: | ---: |
| Swiss Alps (Samedan) | 31.71 MB | 26.19 MB |
| French Alps (Chambéry and Courchevel) | 44.67 MB | 29.29 MB |
| Canary Islands (nine airports) | 31.37 MB | 26.81 MB |
| Zezna 172 | 0.90 MB | 0.22 MB |
| Ambus 330 | 1.34 MB | 0.33 MB |
| Ambus 380 | 2.95 MB | 0.98 MB |
| Ambaing 747 | 2.20 MB | 0.87 MB |
| Ambaing 757 | 6.52 MB | 2.14 MB |
| Ambus 320 | 3.60 MB | 1.12 MB |
| Ambarer 175 | 3.17 MB | 1.17 MB |
| Ambaing 777 | 2.42 MB | 0.83 MB |
| Ambaing 787 | 6.12 MB | 1.94 MB |
| Ambadough 10 | 1.75 MB | 0.50 MB |

Progress measures file bytes after decompression. **Retry aircraft** and **Retry scenery** reuse verified files. Removing a pack clears only its saved files. A map or aircraft already loaded in memory remains usable until you close the game. Removing the remembered jet resets the next sign-in to the Zezna. Restore a removed starter aircraft in **Downloads**. Browsers can reclaim site storage, so check your downloads before going offline.

The game remembers your aircraft, volume, mute, camera shake, render mode and battery saver on this device. **Adaptive** adjusts resolution during play and is the default on touch devices. **Performance** reduces resolution and hides trees. Performance mode, Adaptive on touch devices and devices reporting 4 GB of memory or less use smaller textures. The longest side is limited to 1024 pixels for island scenery, 1536 for island runways and 2048 in the Alps. Reload to apply a change to texture size. **Battery saver** limits rendering to 30 FPS while preserving the physics timestep.

The simulator requests a screen wake lock during flight when supported. Switching apps pauses the flight. If the graphics context is lost, wait for the 3D view to return and choose **Resume flight**.

Game updates appear on the flight mode screen. To check manually while online, choose **Menu → Check for updates** in the deployed game or production preview. Choose **Update game** when you're ready to reload.

### Production hosting

The game runs at [fly.madebydap.com](https://fly.madebydap.com). See [About the game](https://fly.madebydap.com/about/) and [Privacy](https://fly.madebydap.com/privacy/) for account information.

Serve the contents of `dist` at the origin root over HTTPS. Keep `/sw.js` and `/index.html` revalidatable. The build writes Brotli sidecars next to the original `.bin` files. The preview server negotiates them automatically. Configure your host to serve the matching `.bin.br` for a `.bin` request when the client accepts Brotli, with `Content-Encoding: br`, `Content-Type: application/octet-stream` and `Vary: Accept-Encoding`. Keep the original files for other clients. The game works without this optimization.

The service worker caches the menu, renderer, fonts, icons and previews. Map and aircraft files use individual SHA-256 revisions, so a code-only release keeps existing downloads. Preserve query strings and serve the original file bytes after HTTP decoding. Automatic image conversion changes the checksums.

### Player account

The local pilot is available only on the Vite development server at `localhost`, `127.0.0.1` or `[::1]`. Builds, including `npm run preview`, use guest mode without a backend. To test real sign-in, set `VITE_GAME_API_ORIGIN=http://localhost:8080` in `.env.local` and restart Vite. This disables the local pilot even if the API is unreachable. Use `http://localhost:5173` for the game. The separate `madebydap-game-api` project documents Google credentials, Turso migrations and the allowed game origins. Keep all secrets in the backend.

Choose a locked tile or **Menu → Profile · Sign in**, then **Sign in with Google**. When configured, the game checks `GET /v1/me` on menu entry, when focus or connectivity returns, in the account panel and before starting a restricted flight. If the check fails, guest flights remain available. Signing out ends the session across games on this browser. Guest play keeps the signed-in pilot's aircraft preference and downloads intact. The browser enforces these gameplay limits locally. The scenery and aircraft packs remain public.

Signed-in stats sync across devices via `POST /v1/flight/stats`. Before releasing the game, run the updated game API’s `migrate` command to add the aircraft counters, including `flights_320`, `flights_175`, `flights_777`, `flights_787` and `flights_10`, and deploy that API. Each browser keeps separate counters for each player. If a save fails, the next checkpoint, sign-in or visit to **Profile** retries it. Guest and local pilot stats stay separate on this device. Clearing site data removes local stats and unsynced changes.

Run `npm run test:account` for the browser tests with simulated endpoints. They cover player stats, account changes, locked aircraft, per-aircraft saves, download retries and switching aircraft during a download. The button artwork comes from [Google's approved sign-in assets](https://developers.google.com/identity/branding-guidelines).

### Release to Cloudflare

The [Flight simulator workflow](.github/workflows/game.yml) checks the simulation, browser sign-in, offline play and the R2 build on pull requests and pushes to `main`. It also checks the Workers-only build when `VITE_ASSET_BASE_URL` is unset. Leave `DEPLOY_GAME` unset to run checks alone.

To serve the complete game from Cloudflare Workers Static Assets, leave `VITE_ASSET_BASE_URL` unset. Set `VITE_GAME_API_ORIGIN` before building if you want sign-in. Run `npm run build -- --outDir dist/web` and `node scripts/verify-release.mjs --cloudflare` to check this release locally.

| GitHub Actions setting | Value |
| --- | --- |
| Variable `GAME_ORIGIN` | `https://fly.madebydap.com` |
| Variable `VITE_GAME_API_ORIGIN` | `https://game-api.madebydap.com` |
| Variable `CLOUDFLARE_ACCOUNT_ID` | Account that owns the `crash-flight-sim` Worker |
| Secret `CLOUDFLARE_API_TOKEN` | [Scoped Workers deployment token](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) |

After the checks pass, set the **repository variable** `DEPLOY_GAME=true` and run **Actions → Flight simulator → Run workflow** on `main`. This enables publishing on subsequent pushes to `main`. The deployment job uses the `production` environment. Connect the Worker's custom domain under the same parent domain as the API. A `workers.dev` preview won't share the production session.

### Optional Cloudflare R2 storage

For split hosting, connect the [R2 custom domain](https://developers.cloudflare.com/r2/buckets/public-buckets/) `game-assets.madebydap.com` to a dedicated public bucket in the same Cloudflare account as the Worker. Allow `GET` and `HEAD` from `https://fly.madebydap.com` in the [bucket CORS policy](https://developers.cloudflare.com/r2/buckets/cors/). Anyone who knows an object URL can read it. Keep private data out of the bucket.

Add these GitHub Actions settings alongside the Worker settings above. Use an [R2 Object Read & Write token](https://developers.cloudflare.com/r2/api/tokens/) scoped to this bucket. The workflow uses the standard R2 endpoint for `CLOUDFLARE_ACCOUNT_ID` and region `auto`.

| GitHub Actions setting | Value |
| --- | --- |
| Variable `R2_BUCKET_NAME` | `madebydap-game-assets` |
| Variable `VITE_ASSET_BASE_URL` | `https://game-assets.madebydap.com/flight` |
| Secret `R2_ACCESS_KEY_ID` | R2 access key ID |
| Secret `R2_SECRET_ACCESS_KEY` | R2 secret access key |

For the first R2 setup, set the repository variable `DEPLOY_GAME=false` and run the workflow on `main`. With the asset URL configured, a separate job checks the settings, reads the Worker's deployment status and tests listing the bucket's `flight/` prefix. It runs without checking out the repository. The checks make no uploads and do not test write permissions. Unset `DEPLOY_GAME` to skip both connection checks and publishing.

For a local check, set `VITE_ASSET_BASE_URL` and `VITE_GAME_API_ORIGIN` before running `npm run build` and `node scripts/verify-release.mjs`. The workflow syncs `dist/packs/` to the bucket's `flight/` prefix. Each path includes the original file's SHA-256 digest. The staged `.bin` objects use `Content-Encoding: br` and `Content-Type: application/octet-stream`.

The workflow downloads all map and aircraft files to verify CORS and content integrity before publishing `dist/web/` to Workers. If verification fails, the previous frontend stays active. To return to Workers-only hosting, remove `VITE_ASSET_BASE_URL` and redeploy if all files fit the Workers size limit. Retain old pack files for installed clients and rollbacks.

### Google sign-in for production

Open [About](https://fly.madebydap.com/about/) and [Privacy](https://fly.madebydap.com/privacy/) in a signed-out browser after deployment. Use those URLs in [Google Auth Platform Branding](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification) for **Made by Dap Games**. Verify ownership of `madebydap.com` in Search Console. The web client uses `https://game-api.madebydap.com/v1/auth/google/callback` and requests only `openid` and `profile`. Check the support contact and test login, reload and logout before changing the [audience](https://support.google.com/cloud/answer/15549945?hl=en) to production.

## Cockpit view

Press **I** to move into the left seat or return to Chase. Resetting a flight keeps you in the cockpit. An airframe failure in the cockpit switches to Chase.

All nine jets share a fixed forward view through the captain’s windshield. The display tracks power for each engine, individual gear locks, flap angle and speed brake travel. The Ambaing 747 pilot sits above the main deck. With Tilt enabled, the view rolls with your device and the green heads-up display stays on the glass. Dragging, pinching or scrolling leaves the framing unchanged. Use the throttle on the right and the bottom bar for flaps, gear, speed brakes and reverse thrust. Press **H** to hide or restore the instruments.

![Ambus 330 cockpit over the Alps](docs/cockpit-330.jpg)

Read heading across the top, indicated airspeed (IAS) and ground speed (GS) in knots on the left, and estimated wheel height above ground (AGL) in feet and vertical speed (VS) in feet per minute on the right. The fixed chevron marks the nose direction. The winged circle shows where you’re flying. The pitch lines bank with the horizon.

### Zezna 172

![Zezna 172 cockpit in the Alps](docs/cockpit-172.jpg)

The Zezna has fixed landing gear, so the gear button is hidden. The green instruments sit on the front windshield above the analog panel. Drag to look around and scroll or pinch to zoom. The markings move out of sight when you look away from the windshield. Double-click or double-tap the scene to look forward and reset zoom.

The yokes follow keyboard, joystick and tilt input. They turn with roll, pull back when you raise the nose and move forward when you lower it. The black throttle knob moves as you adjust power.

The blue-and-brown attitude indicator shows pitch and bank. Look to its left for indicated airspeed and to its right for altitude in feet. Heading and vertical speed are below. The bearing pointer tracks the nearest simulator airport. The radio frequencies and switches are decorative.

### Ambus 330

The Ambus 330 uses a simplified fly-by-wire control system in `src/flyByWire.ts`. In flight, pulling commands more load and sideways movement commands roll rate. Centering the stick holds banks up to 33° and eases steeper banks back toward 33°. The controls trim automatically and limit pitch, bank, load, angle of attack and speed. A landing flare mode changes pitch response near the runway. Wing or tail damage can trigger a simplified direct mode.

The simulation assumes a mass of 185 tonnes, two engines rated at 320 kN each and a wing area of 361.6 m². The model has a 60.2 m span. The cabin windows follow the curve of the fuselage, with a smaller window in each exit door. At night each pane lights up individually. Leading-edge slats, flaps, spoilers, ailerons, elevators and the rudder move on the supplied skin. The elevators rest flush with the tailplane. Each flap moves the rear sections of its track fairings. Each main gear truck has two rotating axles. On retraction the nose wheels straighten, fold forward and tuck into the bay before the doors close. The coefficients, limits and control response are gameplay estimates.

![Plain white Ambus 330 over the Alps](docs/ambus-330.jpg)

### Ambus 380

Choose **Ambus 380** in the aircraft strip. For a landing, try **Free flight → Chambéry → Final approach → Runway 36**. In Orbit view, look under the wings to see the four main trucks tilt. Each wing truck carries two axles and each body truck carries three. The front wheels hang lower in flight, the trucks level as they touch down, and the suspension compresses under load. All 22 wheels spin.

Press **I** to see the cockpit. Four gauges show simulated engine power from left to right. The five gear indicators fill during extension, turn green when locked down and show a cross for a failed leg. The flap symbol follows the actual flap angle. Press **I** again to return to the exterior view.

The 380 shares the 330’s fly-by-wire controls. On a runway start, use the preset 15° flaps and rotate at 150 kt. The simulation assumes a mass of 430 tonnes, four engines producing up to 350 kN each and a wing area of 845 m². These are gameplay estimates.

The plain white finish retains both rows of cabin windows and the six cockpit panes. The fans, slats, flaps, track fairings, spoilers, ailerons, elevators and rudder move separately. The supplied [model by Brout](https://sketchfab.com/3d-models/airbus-a380-98d21f9c8104445f814cef47ef992889) is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Run `python scripts/ambus380.py` to rebuild the aircraft pack from `models/ambus380.glb`.

![Ambus 380 on final approach with flaps and gear extended](docs/ambus-380.jpg)

| Front axles lower on approach | Engine, gear and flap instruments |
| --- | --- |
| ![Four main trucks with the nose of the aircraft to the right](docs/gear-380.jpg) | ![Ambus 380 cockpit approaching Chambéry](docs/cockpit-380.jpg) |

### Ambaing 747

Select **Ambaing 747** in the aircraft strip to download the four-engine jet. For a first flight, choose **Free flight → Chambéry → Runway → Runway 36**. Start with 10° of flaps and raise the nose at 150 kt. Switch to Wing view to watch the two right engines and the wing flex. Choose the 747 as a runway obstacle to practice a go-around or test a collision.

The 747 uses direct controls. Press `[` to trim nose down or `]` to trim nose up. The trim stays where you set it. Use opposite roll input to level the wings after a turn and pull back gently to flare before touchdown. The 747 has no automatic bank recovery or flight envelope protection.

The simulation uses a mass of 268 tonnes, a wing area of 511 m² and four engines with 215 kN of thrust each. Each nacelle can break away separately. The nose gear, two wing trucks and two body trucks have separate suspension and wheel contact. The flap lever has stops at 0°, 1°, 5°, 10°, 20°, 25° and 30°. These settings and the control response are gameplay estimates.

This aircraft adapts the [model by LB&SCR E2](https://sketchfab.com/3d-models/pan-am-747-100-n657pa-texturing-fixed-f8ba48e2af5542c785a521155bb6f091) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [asset credits](public/credits.txt) for the changes.

### Ambaing 757

Select **Ambaing 757** for a twin-engine jet with manual trim. In **Free flight**, choose Runway 36 at Chambéry. Use 10° of flaps and start raising the nose at 140 kt. Aim for about 9° of pitch until the main wheels lift off to keep the long tail clear of the runway.

The simulator uses an estimated mass of 94.5 tonnes, a wing area of 185 m² and 181 kN of thrust per engine. The white engine casings surround dark spinning fans. Each side of the cabin has three doors and two overwing exits. Four fairings under each wing move with the flaps. The flaps, slats, spoilers, ailerons, rudder, elevators and fans move independently. See [the aircraft credits](public/credits.txt) for the original model by 1883.

![Ambaing 757 with flaps and gear down, white engine casings and dark fans](docs/ambaing-757.png)

### Ambus 320, Ambarer 175, Ambaing 777, Ambaing 787 and Ambadough 10

Use these starting settings in the simulator. The aircraft weights, thrust, handling and rotation speeds are game estimates.

| Aircraft | Controls | Takeoff flaps | Raise the nose at |
| --- | --- | ---: | ---: |
| Ambus 320 | Fly-by-wire | 15° | 138 kt |
| Ambarer 175 | Manual trim | 15° | 136 kt |
| Ambaing 777 | Fly-by-wire | 10° | 148 kt |
| Ambaing 787 | Fly-by-wire | 10° | 144 kt |
| Ambadough 10 | Manual trim | 15° | 143 kt |

Switch to the wing camera and press **F** to watch the flaps travel back and rotate as the slats extend. Press **X** to raise the spoilers. The ailerons, elevators and rudder pivot on separate hinges. Each engine has its own rotating fan and can break away on impact. On the Ambadough 10, the middle gauge shows power from the tail engine, which also supports the fin.

![Ambadough 10 with gear and flaps extended above the French Alps](docs/ambadough-10.jpg)

## Normal flight

Choose a departure airport and takeoff runway. Signed-in pilots then choose a destination. Guests return to Samedan automatically. Choose the landing runway to see both ends of the route in the top row.

Select **Route map** to preview the route or **Start flight** to go straight to the runway. You can change aircraft without losing your route.

![Top row with the route from Chambéry 36 to Samedan 21 and Start flight](docs/normal-flight.jpg)

| Departure | Destination | Route |
| --- | --- | --- |
| Chambéry 36 | Chambéry 36 | Fly a circuit back to the same runway end |
| Chambéry 36 | Chambéry 18 | Turn around over the lake and land in the opposite direction |
| Courchevel 04 | Chambéry 36 | Follow the French valleys |
| Courchevel 04 | Samedan 21 | Leave France to the east and enter the Engadin |
| Samedan 21 | Courchevel 22 | Leave the Engadin to the west and return to France |

All remaining gates on the current map appear together. Each set of brackets faces the incoming leg of the route and stays fixed as you move the camera. Fly through the brightest gate first. If you miss it, circle back. Press **M** for the moving map. After the last gate, touch down on the runway in the selected direction. Press **R** and choose **OK** to restart the whole route at your original departure airport.

On flights between maps, fly through the dark green **END** gate near the edge of the first map. The flight pauses briefly while the next region loads. You resume in the air on the other map with the same speed, heading and aircraft settings. The distance counter excludes the jump between maps. Reaching an unmarked edge still pauses the flight.

| Leaving the French Alps | Loading the Engadin |
| --- | --- |
| ![Zezna approaching the END gate for Samedan](docs/end-gate.jpg) | ![Loading screen with a single progress bar](docs/map-transfer.jpg) |

Courchevel's short runway and surrounding ridges make some combinations experimental, especially uphill departures on 22 and flights in any jet. Try departing downhill on 04 and landing uphill on 22.

## Free flight

Open **Free flight** and choose an airport. Select **Runway**, **Taxiway**, **Parking** or **Final approach**, then choose a position. Select the tile with the map icon to check your position or change it on the chart. Press **Start flight** when ready.

**Runway obstacle** defaults to **Clear runway**. To practice an obstacle encounter, choose a plane to park across the runway midpoint. The chart marks it in red. The parked plane stays still until impact. Resetting the flight restores the same setup, including the parked plane. A new Free flight starts with a clear runway.

**Final approach** starts you in the air with full flaps and the gear down. The ridge behind Courchevel 04 requires a short, steep descent. Try Chambéry first for a gentler approach.

| Airport | Runway ends | Taxiways | Parking |
| --- | --- | --- | --- |
| Chambéry (LFLB) | 36 north or 18 south | A1 near 36 or A2 near 18 | Stand 01 north or 02 south |
| Courchevel (LFLJ) | 04 downhill or 22 uphill | A east or B west | Stand 01 east or 02 west |
| Samedan (LSZS) | 03 northeast or 21 southwest | A main apron or B east midfield | Stand 01 south or 02 north |
| Gran Canaria / Las Palmas (GCLP) | 03L, 21R, 03R, 21L | A, B | 01, 02 |
| Tenerife North / Los Rodeos (GCXO) | 12, 30 | A, B | 01, 02 |
| Tenerife South (GCTS) | 07, 25 | A, B | 01, 02 |
| Fuerteventura (GCFV) | 01, 19 | A, B | 01, 02 |
| Lanzarote (GCRR) | 03, 21 | A, B | 01, 02 |
| La Palma (GCLA) | 36, 18 | A, B | 01, 02 |
| La Gomera (GCGM) | 09, 27 | A, B | 01, 02 |
| El Hierro (GCHI) | 16, 34 | A, B | 01, 02 |
| El Berriel (GCLB) | 07, 25 | A, B | 01, 02 |

The blue marker shows your start and heading. The chart rotates to fit the runway. The north arrow shows its orientation. Taxiway and stand names describe the simplified simulator scenery.

At Samedan the 1,840 m runway slopes gently down toward the northeast. Runway 21 has a displaced landing threshold. From either stand, turn right along the apron and take the west connector to the runway. The markings in this region come from the aerial photos.

Runway starts have takeoff flaps set. Taxiway and parking starts have flaps retracted. Add a little power with **W** to release the parking brake, steer with **Q / E**, reduce power with **S** and brake with **B**. Follow the yellow lines and the north-up moving map. Set flaps with **F** before takeoff.

For an easier departure, try either end of Chambéry’s 2,020 m runway. Courchevel has just 537 m of runway and a steep slope. Try the Zezna on 04. The uphill 22 start and all nine jets at Courchevel are available for experiments.

## Scenarios

Open **Scenarios** to see the airborne starts. Swipe or use the arrows to browse, then select a scenario to see its description and **Start flight**.

| Flight | Starting position |
| --- | --- |
| Alpine flight | Airborne near Courchevel, in a gentle right turn |
| Water landing | Lac du Bourget, set up for a water landing |
| Engadin valley | Above the Inn valley, heading southwest toward Samedan |
| Canary Islands | Over the Atlantic off Las Palmas at 1,150 m, heading south |

Press **R** and choose **OK** to restart the same flight with the same aircraft. The Zezna has fixed gear, a single propeller and up to 30° of flaps. Gear retraction, reverse thrust and speed brakes are available on all nine jets.

**Try a takeoff** in any aircraft from **Free flight → Chambéry → Runway → Runway 36 → Start flight**. Hold W until full power. This releases the parking brake. At the rotation speed shown for your aircraft (55 kt for the Zezna or 136–150 kt for the jets), gently hold the down arrow to raise the nose, easing off as the aircraft climbs. In any jet, press G after liftoff. Retract the flaps in steps with V as speed builds.

**Try a landing in the Ambus 330** with **Chambéry → Final approach → Runway 18 → Clear runway**. Let the airplane follow its initial trim down toward the runway. The right-hand readout shows approximate wheel clearance. At about 25–30 ft, bring the throttle to idle with S and briefly pull back with the down arrow. After main-wheel contact, deploy the speed brakes with X and hold B. The touchdown report shows main-gear contact speed in ft/min.

Select **Water landing**. Leave the controls neutral to reach the lake about ten seconds into the flight. The Zezna’s fixed gear can catch on the water and collapse. In the Ambus 330, reset with R and try lowering the gear or banking before contact to see how the loads change.

![Ambus 330 touching down on Lac du Bourget](docs/impacts/water.jpg)

These are instructions for this simulation only. It uses estimated aerodynamic coefficients, mass, inertia and damage limits. It is unsuitable for real aircraft training or navigation.

## Controls

On a phone or tablet, hold your device in landscape. If the game shows a rotation prompt, turn your device sideways or tap **Enter fullscreen** when available. Switching to portrait pauses an active flight. Turn back to landscape and tap **Resume flight** to continue.

On touch devices with motion support, your first flight waits for you to choose **Tilt** or **Joystick** once the aircraft is in place. Your choice lasts until you reload the game. Change it in **Pause → Settings**. Devices without motion support use the joystick automatically.

On touch devices, the joystick and throttle fade out after three seconds without input. The bottom buttons also fade except in the jet cockpit. Tap the view to bring back the controls. They stay visible while you hold a control.

- **Camera** — Tap the camera to cycle views. In exterior views and the Zezna cockpit, drag with one finger to look around. Spread two fingers to zoom in or pinch them together to zoom out. The jet cockpit faces forward. Map follows the aircraft automatically.
- **Left joystick** — The stick sits to the left of the speed scale. Move left or right to roll. Pull down to raise the nose or push up to lower it. Release to center the stick.
- **Throttle** — The circle shows your throttle setting from 0% to 100%. Drag it up or down to set power. Drag it sideways for rudder or nose-wheel steering. Release to center the rudder and keep your throttle setting.
- **Reverse thrust** — On any jet after touchdown, drag the throttle circle past idle to the bottom of the track. It changes to **REV** until you release it, then returns to idle.
- **Flaps** — Tap the round **Flaps** button on the bottom bar. Slide right to extend or left to retract. The slider snaps to the aircraft’s flap settings. Tap the button again or tap outside to close it.
- **Speed brakes** — On jets, tap **SPD BRK** to deploy the speed brakes. Tap again to retract them. The panels rise smoothly to a third of their travel in flight and extend the rest of the way on touchdown. Full extension from the stowed position takes 1.2 seconds on the ground. Tap again during movement to reverse direction.
- **Wheel brakes and gear** — Hold **Brake** to apply the wheel brakes on the ground. It releases and disappears at liftoff and returns at touchdown. Tap the wheel icon to raise or lower the landing gear on any jet in flight. The arrow shows the selected position. The wheel outline is dashed while the gear moves. A cross indicates damage. The Zezna has fixed gear.

### Tilt

Choose **Tilt** to hide the joystick and steer with the accelerometer. Allow motion access if prompted. Hold the device in a comfortable position as you start or resume the flight.

- Lower the left or right edge to bank that way. Tip the top edge toward you to raise the nose or away from you to lower it.
- The five 3D cameras roll with your device, even on the runway. The exterior scales and touch controls stay fixed on screen. The map stays north up.
- The sliders and bottom buttons work as usual. Choose **Joystick** in Settings to restore the left stick.
- Pause and resume to recenter. If you rotate the screen, hold steady for a moment while the controls recenter.

Motion readings stay on your device. Use HTTPS or localhost for motion access. If the browser denies access, choose **Joystick** to continue. If readings stop during flight, the joystick returns automatically.

### Keyboard and mouse

| Input | Action |
| --- | --- |
| Up / Down | Push the nose down / pull the nose up |
| Left / Right or A / D | Roll left / right |
| Q / E | Rudder and nose-wheel steering |
| W / S or drag the right slider up / down | Raise / lower throttle |
| [ / ] | Trim nose down / up (automatic in normal flight on the Ambus 330 and 380) |
| G | Extend or retract gear, subject to weight-on-wheels interlock |
| F / V | Extend / retract flaps one step |
| X | Toggle speed brakes on jets |
| B | Hold wheel brakes |
| L | Toggle parking brake |
| Hold T | Apply reverse thrust on jets while on the ground. Release to return to idle |
| C / H | Change camera / hide or restore instruments |
| I | Switch between cockpit and chase |
| Right-drag in Chase | Look around until you release the button |
| Drag / scroll / double-click | Look around / zoom / recenter in Orbit or the Zezna cockpit |
| M / K | Toggle Map and the previous view / open Help |
| P / R | Pause or resume / ask to reset the current flight |
| J | Open or exit instant replay |

The compass shows aircraft heading, including in Orbit and Map. The left scale shows indicated airspeed (SPD) and ground speed (GS) in knots. The right scale shows height above the surface (ALT) in feet and vertical speed (VS) in feet per minute. The right slider follows the throttle setting in every flight view, including when you use W and S. The Flaps button shows the selected angle. Opening a dialog suspends simulation.

In exterior views the winged circle (birdie) marks where the current flight path from wheel height meets the runway, terrain or water. It assumes constant velocity, so a flare or turn changes the indicated spot. With clear sky ahead it shows the direction of travel. It disappears on the ground and when you look away from the flight path.

Flight notifications show the aircraft name and the current message. Tap or click the **×** on a notification to dismiss it. Closing a parking brake notification leaves the brake engaged. The message can return when you engage the brake again or reset the flight.

## Wing flex and damage

The wingtips flex slightly as each wing takes more load. They settle back as the load eases. **Wing overload** means at least one wing has exceeded its estimated limit. Sustained overload can weaken the wing roots and eventually tear a wing off, even without a collision.

The HUD identifies a damaged wing or tail. A bent panel can lose lift, add drag and restrict movement of the controls farther out on the wing. Losing a tip may still leave enough aileron travel to level the aircraft. Losing a larger section can make the aircraft roll toward the damaged side even with full opposite input. Tail damage reduces pitch or yaw control depending on which surfaces remain.

## How it works

- `src/flight.ts` advances translation and quaternion attitude at 120 Hz. Local airflow, angle of attack, sideslip, density, flap geometry, thrust, stall and drag affect the forces and moments. The gear assemblies use individual suspension, rolling inertia, friction-limited slip, brakes and overload limits. The main tyres on each truck share one contact patch.
- `src/aerodynamics.ts` estimates lift and roll from six panels on each side. It uses the attached mass, lateral center of gravity, panel positions, angles and available control travel. The wing damage model reflects the relationship between asymmetric lift and roll control described in [NASA Langley's study of damaged transport aircraft](https://ntrs.nasa.gov/citations/20120014568). The coefficients, elastic travel and overload thresholds are simulation estimates for each aircraft.
- `src/structure.ts` divides the four-engine jets into 28 main sections each, the Ambadough 10 into 27, the twin-engine jets into 26 each and the Zezna into 22. Four attachments at each joint yield independently. Compression, shear and stretching change the rest shape permanently. The side in compression can buckle and hold while the opposite side opens. The section boundaries in `src/*-cuts.json` and `src/jetGeometry.json` determine where the main beams can separate.
- `src/shell.ts` wraps each fuselage section in rows of 12 panels. Impact work from the contact impulse and sliding friction permanently displaces local panels. As they collapse, their collision probes move with them. Torn panels stop supporting the shell. A strip that tears off inherits mass, velocity and rotation and can strike terrain, buildings or another aircraft. Missing material weakens the corresponding longitudinal load paths, so a later impact can finish a fracture. Surface contacts on land retain support from the inner structure. Buoyancy still uses the original volume probes.
- `src/crash.ts` takes over on airframe contact, gear collapse or sustained overload. Each section inherits the aircraft's velocity and rotation. At 240 Hz the solver transfers impulses between connected sections and resolves contacts with terrain, obstacles and separated pieces. A detached wing can hit the ground again, bend and lose an engine. A wing that remains partly attached can still produce lift. Damage follows the initial conditions and controls at each simulation tick.
- `src/airport.ts` parks Zeznas at Courchevel and Zeznas and Ambus 330s at Chambéry. Each stays idle until an aircraft or a loose part hits it. The solver transfers equal and opposite impulses through the sections in contact. Both aircraft can move, dent and break apart. Resetting the flight restores all parked aircraft.
- `src/plane.ts` and `src/tornSkin.ts` subdivide the original hull mesh, blend permanent folds across adjacent panels and let torn faces travel with their own fragments. Each jet has a simplified floor and frame webs inside the skin. The same deformation drives the shadow pass. Gear, propeller, control surfaces and scorch marks stay local to each aircraft. `src/effects.ts` handles smoke, ignition, sparks, dust, spray, tyre puffs and Web Audio. Particle scatter is cosmetic.
- `src/world.ts` and `src/terrain.ts` share elevation data with local runway grading. The French map covers roughly 110 × 82 km. The Swiss map covers about 61 × 61 km. Near each map boundary the simulator pauses so you can reset the current flight or return to the main menu. Buildings use approximate collision boxes and aircraft use contact spheres per section.
- The Canary Islands use Sentinel-2 satellite imagery from Spain’s IGN and PNOA orthophotos around airports and Las Palmas. The island photos are capped at 2048 pixels on the longest side. Separate runway photos retain 50–73 cm per pixel at standard quality. Some areas are blurred in the source photos. Copernicus GLO-30 heights are resampled to a 40 m grid in UTM zone 28N. The terrain meets the ocean at sea level. Coastlines, airport grades and terminal footprints are approximate.
- In the Engadin, Sentinel-2 satellite imagery covers the region. SWISSIMAGE aerial photos cover 16 × 16 km around LSZS, with 25 cm pixels on the airfield. The terrain combines Mapzen heights with a 5 m grid derived from swissALTI3D near the airport. The runway grade follows a fit to the surveyed centreline. Headings use Swiss grid north. `src/samedan.ts` renders 1,232 simplified swissBUILDINGS3D footprints as one box each. All windows, doors, signs and roof details are textures. Larger lakes use water contact physics and retain the photographed surface.
- Surface response depends on local slope, airport pavement and a map estimated from imagery and elevation. Grass and woodland allow the aircraft to dig in, and rock resists penetration.
- `src/water.ts` draws moving waves, wind ripples and foam. Standard and High quality reflect the scene on nearby water. Performance mode uses sky reflections. The renderer and physics share lake masks, elevations and wave heights. Each immersed section contributes buoyancy, drag, planing lift and impact loads. A gentle ditching can leave the hull floating. Engines lose thrust as they fill with water and detached engines can sink. The model uses estimated coefficients and omits detailed flooding and lakebed depths.
- `node scripts/menu-valley.mjs` rebuilds the lightweight Samedan preview from the bundled Engadin elevation grid and imagery. It uses Chrome via Playwright. Both preview files are cached with the menu for offline use.
- `python scripts/surfaces.py` rebuilds `public/land.bin` and `src/lakes.json` from the bundled imagery and terrain grid. It identifies 16 large, mostly level water areas. Shorelines are approximate at the grid's 27 m resolution. Small ponds and rivers can still appear as aerial imagery.
- `src/Hud.tsx`, `src/TouchControls.tsx` and `src/sim.ts` handle instruments, controls and presets. A second camera pass in `src/cockpit/` draws the Zezna’s original cockpit or the shared jet windshield without changing the terrain’s depth precision. The display in `headUp.ts` projects a separate high-resolution canvas onto the windshield. The exterior scales in `exteriorInstruments.ts` use the aircraft stencil to hide only the parts behind the aircraft. The flight-path marker in `exteriorHud.ts` uses the world camera.
- `src/clouds.ts` renders a drifting volumetric cloud layer. The main view uses scene depth to blend mist into terrain, buildings and runway lights. The same density and altitude settings drive terrain shadows, aircraft lighting and sun glare. Render quality controls cloud resolution and sampling. Clouds have no effect on flight physics.
- `src/daylight.ts` drives sky color, fog, reflections and lighting from the flight clock. Terrain tiles store normals and sample a reduced elevation grid to shade slopes behind ridges. `src/lights.ts` places aircraft and ground lights. Street lighting in France is procedural, while Samedan uses the building footprints. `src/lens.ts` adds a flare when the sun is visible.

## Impact examples

NASA's [transport fuselage drop tests](https://ntrs.nasa.gov/api/citations/19900016052/downloads/19900016052.pdf#page=5) describe local frame rupture and permanent bending around the lower shell. [Fokker F28 section tests](https://ntrs.nasa.gov/citations/20180004391) show how the wing box and forward fuselage respond differently to impact. The simulation uses those observations and the connection between [plastic yielding and ductile fracture](https://jamesobrien.com/papers/Obrien-GMA-2002-08/index.html) as qualitative guides. Panel mass, failure work and stiffness are gameplay estimates. This model cannot predict the outcome of a real accident.

[Watch the roof and belly strikes in slow motion](docs/impacts/engine-strikes.webm). A detached engine crosses the same part of the Ambus 330 at 95 m/s in both runs. Only the height changes. This isolated test uses the game's collision solver and meshes with gravity and no aerodynamic loads. Playback runs at one eighth speed.

The earlier ground-impact examples below were captured in the running simulator with the gear retracted. Speeds are the initial forward and downward velocities in each test.

| Runway slide | Banked hillside strike | Nose-first impact |
| --- | --- | --- |
| ![Ambus 330 sliding on the runway with the wings still attached](docs/impacts/slide.jpg) | ![Right wingtip sheared off on a hillside](docs/impacts/hillside.jpg) | ![Detached nose and engines sliding ahead of the folded fuselage](docs/impacts/nose.jpg) |
| 71 m/s forward, 2 m/s down, wings level | 88 m/s forward, 17 m/s down, 38° right bank | 86 m/s forward, 62 m/s down, 35° nose down |

## Tests and assets

- `scripts/ambus-test.ts` checks manual trim and steep banks on manually trimmed jets, plus bank hold, flight protections and flare mode on fly-by-wire jets. All nine jets go through flap detents, takeoff and a full-stop landing. The tests also check speed brake deployment, retraction, mid-stroke reversal and replay.
- `scripts/flight-damage.ts` runs with `npm test` and checks rolling pull-ups, overload, mirrored wing cuts, a bent but attached wing, lost control surfaces and reset on all ten aircraft.
- `scripts/shell-test.ts` sends a detached nacelle across the Ambus 330 at different speeds, heights and stations. It checks near misses, permanent dents, local roof and belly tears, damage across a joint, mass conservation, repeatable debris trajectories, mesh separation and reset.
- `npm test` checks all 676 Normal flight routes for gate order, terrain clearance, map transfers, distance and landing direction. It also covers all 26 Free flight approach directions, ground starts and resets for all ten aircraft at all 74 positions, takeoffs, flight, gear, normal landings, hard touchdowns, water landings, flotation, sliding, mirrored obstacle strikes, nose-first breakup and terrain response. It repeats land and water crashes and compares every section's position, rotation, velocity and attachment wear.
- `npm run build` type-checks and builds the static app in `dist`. Serve that directory at the web root or run `npm run preview`.
- `npm run test:pwa` runs against the latest production build with a temporary Chrome profile and preview server. It exercises installation criteria, retry, compressed transfer, offline launch and flight, preferences, independent map and aircraft removal, graphics recovery and updates.
- `npm run test:browser` starts a local server and drives Chrome with Playwright using a simulated signed-in profile. It delays the jet download and checks that runway obstacles reuse the saved aircraft. It also checks keyboard and touch input, simultaneous gestures, interrupted touches, simulated motion, permission denial, switching between Joystick and Tilt, sensor loss and rotation between portrait and landscape. The local run also compares runway and ocean pixels from 4,200 m above the Atlantic to catch water drawing over Gran Canaria Airport. Set `TEST_URL` to check another server built with an account API origin.
- Runtime assets are included in `public`. No API key or terrain streaming is needed. The optional preprocessing scripts use Python 3.13 with NumPy, SciPy, Pillow and Requests. Run `python scripts/plane.py` to regenerate the aircraft from the ten prepared GLB files in `models/`. It leaves the source files intact. The display names in `src/aircraftNames.json` determine the filenames. For example, `models/ambaing757.glb` and `src/ambaing757-cuts.json` produce `public/ambaing757.bin` and `public/ambaing757.json`. The numeric IDs in preferences and flight counters stay the same. Run `python scripts/ambus380.py`, `python scripts/ambaing.py` or `python scripts/ambaing757.py` to rebuild those jets individually. Run `python scripts/fleet.py` to prepare and bake the 320, 175, 777, 787 and 10, or pass individual IDs. It backs up each fresh source in `.cache/`, applies white paint to the editor GLB and preserves the original material IDs in the mesh metadata. The runtime packs contain the separate control surfaces. `src/jetMaterial.ts` adds the finishes and animates the hinges defined in `src/jetGeometry.json`. Run `node scripts/preview-fleet.mjs` to render the aircraft thumbnails. Run `python scripts/terrain.py` only to refresh the terrain tiles. It uses the network and caches tiles locally.

To regenerate the Canary Islands pack, install pyproj alongside the preprocessing dependencies and run `python scripts/canaries.py`. Source tiles are cached under `.cache/canarias`. The script writes the scenery and `src/canary-grid.json`. Then run `node scripts/preview-canaries.mjs` to capture the nine airports and Las Palmas coast with the in-game terrain and ocean renderer. The IGN service updates its imagery periodically.

To rebuild just the Swiss map, install pyproj and Shapely alongside the preprocessing dependencies and run `python scripts/engadin.py`. The script downloads source tiles to `.cache`, then exports the photos, elevation grids, surface classes and simplified building footprints.

See [asset credits and sources](public/credits.txt) for the aircraft, imagery, elevation data, airport chart references and the sky in older screenshots. Swiss scenery ©swisstopo. Contains modified Copernicus Sentinel data 2025.

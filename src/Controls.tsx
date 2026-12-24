import { sim } from './sim'
import { useTouchMode } from './TouchControls'

const bindings = [
  [
    'Aircraft',
    ['Pitch down / up', '↑', '↓'],
    ['Roll left / right', '←', '→'],
    ['Rudder & steering', 'Q', 'E'],
    ['Throttle up / down', 'W', 'S'],
    ['Trim down / up', '[', ']'],
  ],
  [
    'Takeoff & landing',
    ['Landing gear', 'G'],
    ['Flaps out / in', 'F', 'V'],
    ['Toggle speed brakes', 'X'],
    ['Wheel brakes', 'B'],
    ['Hold reverse thrust', 'T'],
    ['Parking brake', 'L'],
  ],
  [
    'View & simulation',
    ['Cycle camera', 'C'],
    ['Cockpit / chase', 'I'],
    ['Look / zoom', 'Drag', 'Scroll'],
    ['Map / previous view', 'M'],
    ['Hide instruments', 'H'],
    ['Pause / resume', 'P'],
    ['Instant replay', 'J'],
    ['Reset flight', 'R'],
  ],
] as const

export function Controls() {
  const f = sim.f
  const touch = useTouchMode()
  const allAircraft = sim.menu && sim.signedIn
  const rotationSpeed = f.spec.rotate + ' kt' + (allAircraft ? ' in the ' + f.spec.name : '')
  return (
    <>
      {touch && (
        <div className="touchGuide">
          <div>
            <h3>Tilt</h3>
            <p>
              Tilt left or right to roll. The 3D cameras follow your device, even on the ground. Tip the top
              edge toward you to raise the nose or away to lower it. Pause and resume to recenter.
            </p>
          </div>
          <div>
            <h3>Left joystick</h3>
            <p>
              Move sideways to roll. Push up to lower the nose. To take off, pull down gently at {rotationSpeed}
              .
            </p>
          </div>
          <div>
            <h3>Throttle</h3>
            <p>
              The throttle shows the power setting as a percentage. Slide up or down to adjust it and sideways
              to steer.{' '}
              {(allAircraft || f.spec.reverseThrust) &&
                'On the ground, drag the throttle to the bottom for reverse thrust. Release to return to idle.'}
            </p>
          </div>
          <div>
            <h3>Bottom buttons</h3>
            <p>
              Hold Brake on the ground. Tap Flaps and slide right to extend or left to retract.{' '}
              {(allAircraft || f.spec.speedBrakes) && 'Tap SPD BRK to toggle speed brakes. '}
              {(allAircraft || !f.spec.fixedGear) && 'Tap the wheel icon in flight to raise or lower the gear.'}
            </p>
          </div>
          <div>
            <h3>Camera</h3>
            <p>
              Tap the view to bring back the controls after three seconds of inactivity. You start in Chase
              behind the aircraft. Drag to look around and pinch to zoom. Tap the camera to cycle through Orbit,
              Chase, Cockpit, Wing, Flyby and Map. The jet cockpit faces forward. In the Zezna cockpit,
              double-tap the view to look forward again.
            </p>
          </div>
          <div>
            <h3>Instant replay</h3>
            <p>Pause and tap Instant replay. Drag the timeline to review the last 30 seconds of flight.</p>
          </div>
        </div>
      )}
      {!touch && (
        <>
          <div className="bindings">
            {bindings.map(([title, ...items]) => (
              <div key={title}>
                <h3>{title}</h3>
                {items
                  .filter(
                    ([, key]) =>
                      (!f.fbw || key !== '[') &&
                      (allAircraft || key !== 'G' || !f.spec.fixedGear) &&
                      (allAircraft || key !== 'X' || f.spec.speedBrakes) &&
                      (allAircraft || key !== 'T' || f.spec.reverseThrust),
                  )
                  .map(([text, ...keys]) => (
                    <div key={text}>
                      {text}
                      <span>
                        {keys.map((k) => (
                          <kbd key={k}>{k}</kbd>
                        ))}
                      </span>
                    </div>
                  ))}
              </div>
            ))}
          </div>
          <p>
            Drag the throttle up or down for power and sideways to steer. Click Flaps to select an angle. Hold
            W for takeoff and gently pull back with ↓ at {rotationSpeed}. Hold B to brake after touchdown.{' '}
            {(allAircraft || !f.spec.fixedGear) && 'Lower the gear with G before landing. '}
            {(allAircraft || f.spec.reverseThrust) &&
              'On the ground, hold T or drag the throttle to the bottom for reverse thrust.'}
          </p>
          <p>
            In Chase, right-drag for a quick look and release to return. Left-drag to stay in Orbit and
            double-click to return to Chase. The jet cockpit faces forward. In the Zezna cockpit, drag to look
            around, scroll to zoom and double-click to look forward again.
          </p>
          <p>
            Press J to replay up to 30 seconds. Drag the timeline or use the arrow keys to seek. Space plays
            or pauses, and comma and period step through frames. Esc returns to the pause menu.
          </p>
        </>
      )}
      {f.fbw && (
        <p>
          In flight the {f.spec.name} trims automatically. Center the sidestick to hold a bank up to 33°.
          Above 33°, releasing the stick brings the bank back toward 33°.
        </p>
      )}
    </>
  )
}

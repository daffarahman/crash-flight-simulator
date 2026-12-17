import { useLayoutEffect, useReducer, useRef, useSyncExternalStore, type PointerEvent } from 'react'
import { sim } from './sim'
import { clamp } from './world'

const coarse = window.matchMedia('(pointer: coarse)')
function subscribe(change: () => void) {
  coarse.addEventListener('change', change)
  return () => coarse.removeEventListener('change', change)
}
export function useTouchMode() {
  return useSyncExternalStore(subscribe, () => coarse.matches)
}

type Pointer = PointerEvent<HTMLElement>
type Gesture = { move?: (e: Pointer) => void; release: () => void }

// Capture each control separately so lifting one thumb never interrupts the other.
function useGesture(begin: (e: Pointer) => Gesture) {
  const active = useRef<(Gesture & { id: number }) | null>(null)
  const [, redraw] = useReducer((n) => n + 1, 0)
  function release() {
    active.current?.release()
    active.current = null
  }
  useLayoutEffect(() => {
    // A rotation invalidates the drag origins, but never the current throttle setting.
    function cancel() {
      if (!active.current) return
      release()
      redraw()
    }
    window.addEventListener('resize', cancel)
    return () => {
      window.removeEventListener('resize', cancel)
      release()
    }
  }, [sim.f.touch, sim.flying])
  function finish(e: Pointer) {
    if (active.current?.id !== e.pointerId) return
    release()
    redraw()
  }
  return {
    onPointerDown(e: Pointer) {
      if (active.current || e.button !== 0 || !sim.flying || sim.f.crashed) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      active.current = { id: e.pointerId, ...begin(e) }
      redraw()
    },
    onPointerMove(e: Pointer) {
      if (active.current?.id !== e.pointerId || !active.current.move) return
      active.current.move(e)
      redraw()
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
  }
}

function Joystick() {
  const { touch } = sim.f
  const handlers = useGesture((start) => {
    const box = start.currentTarget.getBoundingClientRect()
    const radius = start.currentTarget.firstElementChild!.getBoundingClientRect().width / 2
    function move(e: Pointer) {
      const x = e.clientX - box.left - box.width / 2
      const y = e.clientY - box.top - box.height / 2
      const distance = Math.hypot(x, y)
      const gain = clamp((distance - 4) / (radius - 4)) / (distance || 1)
      touch.roll = x * gain
      touch.pitch = y * gain
    }
    move(start)
    return {
      move,
      release() {
        touch.roll = touch.pitch = 0
      },
    }
  })
  return (
    <div
      className="joystick"
      role="group"
      aria-label="Pitch and roll joystick"
      data-centered={!touch.roll && !touch.pitch}
      {...handlers}
    >
      <div className="stickTravel">
        <div
          className="thumb"
          style={{ left: (1 + touch.roll) * 50 + '%', top: (1 + touch.pitch) * 50 + '%' }}
        />
      </div>
    </div>
  )
}

function Throttle() {
  const f = sim.f
  const { touch } = f
  const handlers = useGesture((start) => {
    const { top, width, height } = start.currentTarget.getBoundingClientRect()
    const travel = height - width
    const idle = top + height - width / 2
    const { clientX: x, clientY: y } = start
    // A track tap sets power. Grabbing the thumb off-centre keeps its current setting.
    const offset = y - (idle - f.throttle * travel)
    if (Math.abs(offset) > width / 2) f.setThrottle((idle - y) / travel)
    const power = f.throttle
    let sliding = false
    return {
      move(e) {
        const dx = e.clientX - x
        const dy = y - e.clientY
        // Ignore small cross-axis movements while steering or changing power.
        touch.yaw = Math.sign(dx) * clamp((Math.abs(dx) - 7) / (width * 0.8 - 7))
        if (Math.abs(dy) > 5) sliding = true
        if (sliding) f.setThrottle(power + dy / travel)
      },
      release() {
        touch.yaw = 0
      },
    }
  })
  return (
    <div
      className="throttle"
      role="slider"
      tabIndex={0}
      aria-label="Throttle"
      aria-description="Drag up or down for power and sideways for rudder"
      aria-orientation="vertical"
      aria-valuenow={Math.round(f.throttle * 100)}
      onKeyDown={(e) => {
        const power = Math.round(f.throttle * 100)
        const targets: Record<string, number> = {
          ArrowUp: power + 1,
          ArrowRight: power + 1,
          ArrowDown: power - 1,
          ArrowLeft: power - 1,
          Home: 0,
          End: 100,
        }
        if (!(e.key in targets)) return
        e.preventDefault()
        e.stopPropagation()
        f.setThrottle(targets[e.key] / 100)
        sim.dirty()
      }}
      data-centered={!touch.yaw}
      {...handlers}
    >
      <div className="leverTravel">
        <div
          className="thumb"
          style={{ top: (1 - f.throttle) * 100 + '%', left: 50 + touch.yaw * 80 + '%' }}
        />
      </div>
    </div>
  )
}

export function WheelBrake() {
  const { touch } = sim.f
  const handlers = useGesture(() => {
    touch.braking = true
    return {
      release() {
        touch.braking = false
      },
    }
  })
  return (
    <button
      className="wheelBrake"
      aria-label="Hold wheel brakes"
      aria-pressed={touch.braking}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') touch.braking = true
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') touch.braking = false
      }}
      onBlur={() => {
        touch.braking = false
      }}
      {...handlers}
    >
      <span>Brake</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="7.5" />
        <path d="M4 4.5a11 11 0 0 0 0 15m16 0a11 11 0 0 0 0-15M12 8.5v4M12 15.5v.1" />
      </svg>
    </button>
  )
}

export function TouchControls() {
  return (
    <div className="touch">
      <Joystick />
      <Throttle />
    </div>
  )
}

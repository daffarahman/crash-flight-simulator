import { Flight } from './flight'
import { B, S, clamp, type Field } from './world'
import type { Images } from './terrain'
import type { PlaneData } from './plane'
import type { Model } from './aircraft'
import { preferences, savePreferences } from './preferences'
import { airborne, changeAirport, groundStarts, startsAt, type FlightStart } from './starts'
import { NormalFlight } from './normalFlight'
import { planRoute, type Route } from './routes'

const views = ['Chase', 'Cockpit', 'Orbit', 'Wing', 'Flyby'] as const
type CameraView = (typeof views)[number]
export type Panel = 'controls' | 'map' | 'settings' | 'pause' | 'downloads' | 'install'
export type MenuStep = 'mode' | 'normal'
export const sim = {
  f: new Flight(preferences.model),
  images: {} as Images,
  buildings: undefined as Float32Array | undefined,
  geos: {} as Record<Model, PlaneData>,
  menu: 'mode' as MenuStep | '',
  menuFrame: undefined as { top: number; height: number } | undefined,
  departure: groundStarts[0],
  runwayObstacle: undefined as Flight | undefined,
  get airStart() {
    return airborne.find((start) => start.field === this.departure.field)!
  },
  route: planRoute(startsAt(B, 'Runway')[0], startsAt(B, 'Runway')[0]),
  get needsSwiss() {
    return this.departure.field === S || (this.menu === 'normal' && this.route.destination === S)
  },
  selectDeparture(field: Field) {
    if (this.departure.field !== field) {
      this.departure = changeAirport(this.departure, field)
      this.route = planRoute(startsAt(field, 'Runway')[0], this.route.landing)
    }
    this.menu = 'normal'
    this.dirty()
  },
  normalFlight: undefined as NormalFlight | undefined,
  ready: false,
  initialized: false,
  running: false,
  panels: [] as Panel[],
  get panel() {
    return this.panels.at(-1)
  },
  view: 'Orbit' as CameraView,
  angle: 0.93,
  elevation: 0.132,
  zoom: 1,
  resetId: 0,
  intro: true,
  align: 0,
  hidden: false,
  muted: preferences.muted,
  quality: preferences.quality,
  adaptive: preferences.adaptive,
  battery: preferences.battery,
  volume: preferences.volume,
  shake: preferences.shake,
  remember() {
    savePreferences(this)
    this.dirty()
  },
  redraw: () => {},
  dirty: () => {},
  sound: () => {},
  notify: () => {},
  mainMenu() {
    this.menu = 'mode'
    this.reset(airborne[0])
  },
  menuBack() {
    this.menu = 'mode'
    this.dirty()
  },
  preview(model: Model) {
    if (this.f.model !== model) {
      if (!this.initialized) this.f = new Flight(model)
      else this.reset(airborne[0], model)
      this.remember()
    }
  },
  launch(start: FlightStart | Route, obstacle?: Model) {
    if (!('gates' in start) && start.field !== this.departure.field) this.selectDeparture(start.field)
    this.menu = ''
    this.reset(start, this.f.model, obstacle)
  },
  restart() {
    this.reset(this.normalFlight?.route ?? this.f.scenario, this.f.model, this.runwayObstacle?.model)
  },
  reset(plan: FlightStart | Route, model?: Model, obstacle?: Model) {
    this.normalFlight = 'gates' in plan ? new NormalFlight(plan) : undefined
    const start = 'gates' in plan ? plan.start : plan
    if (!this.menu && !this.normalFlight && 'd' in start) this.departure = start
    this.f.reset(start, model)
    this.runwayObstacle = obstacle ? Flight.parkedAcross(start.field, obstacle) : undefined
    this.resetId++
    this.running = false
    this.panels.length = 0
    this.hidden = false
    const inside = !this.menu && this.view === 'Cockpit'
    const valley = start.kind === 'cruise' && start.field === S
    this.camera(inside ? 'Cockpit' : start.kind === 'cruise' && !valley ? 'Orbit' : 'Chase')
    this.intro = !inside && start.kind === 'cruise' && !valley
    if (valley && !inside) this.elevation = 0.46
    if (!this.menu) this.start()
  },
  camera(view: CameraView) {
    this.intro = false
    this.align = 0
    this.view = view
    this.angle = view === 'Orbit' ? 0.93 : 0
    const chase = this.normalFlight && view === 'Chase' ? 0.11 : 0.165
    this.elevation = view === 'Orbit' ? 0.132 : view === 'Cockpit' ? 0 : chase
    this.zoom = 1
    this.dirty()
  },
  get flying() {
    return !this.menu && this.running && !this.panel && this.ready && !this.normalFlight?.transition
  },
  start() {
    if (this.menu || this.f.limit) return
    if (this.intro) {
      this.align = 1
      this.view = 'Chase'
      this.intro = false
    }
    this.running = true
    this.panels.length = 0
    this.sound()
    this.dirty()
  },
  open(p: Panel) {
    this.f.keys.clear()
    this.panels.push(p)
    this.dirty()
  },
  close() {
    if (this.panel === 'pause' && this.f.limit) return
    this.panels.pop()
    this.dirty()
  },
  pause() {
    if (this.panel) {
      this.close()
      return
    }
    if (!this.running) this.start()
    else this.open('pause')
  },
  toggleSound() {
    this.muted = !this.muted
    if (!this.volume && !this.muted) this.volume = 0.45
    if (!this.muted) this.sound()
    this.remember()
  },
  action(code: string) {
    const f = this.f
    switch (code) {
      case 'KeyC': {
        const next = views[(views.indexOf(this.view) + 1) % views.length]
        this.camera(f.crashed && next === 'Cockpit' ? 'Orbit' : next)
        break
      }
      case 'KeyI':
        if (!f.crashed) this.camera(this.view === 'Cockpit' ? 'Chase' : 'Cockpit')
        break
      case 'KeyR':
        this.restart()
        break
      case 'KeyP':
        this.pause()
        break
      case 'Escape':
        if (this.running || this.panel) this.pause()
        break
      case 'KeyH':
        this.hidden = !this.hidden
        break
      case 'KeyM':
        this.open('map')
        break
      case 'KeyK':
        this.open('controls')
        break
      case 'KeyG':
        f.toggleGear()
        break
      case 'KeyF':
        f.lever(1)
        break
      case 'KeyV':
        f.lever(-1)
        break
      case 'KeyX':
        if (f.model === '172') return f.message('No speed brakes')
        f.spoiler = !f.spoiler
        break
      case 'KeyT':
        if (f.model === '172') return f.message('No reverse thrust')
        if (f.grounded) {
          f.throttle = 0
          f.reverse = !f.reverse
        } else f.message('Reverse requires touchdown')
        break
      case 'KeyL':
        f.brake = !f.brake
        break
      default:
        return
    }
    this.dirty()
  },
}
export function pauseForInterruption() {
  sim.f.keys.clear()
  if (sim.flying || (sim.normalFlight?.transition && !sim.panel)) sim.open('pause')
}
export function keyboard() {
  const flightKeys = [
    'KeyW',
    'KeyS',
    'ShiftLeft',
    'ArrowUp',
    'ArrowDown',
    'ArrowRight',
    'ArrowLeft',
    'KeyA',
    'KeyD',
    'KeyQ',
    'KeyE',
    'BracketLeft',
    'BracketRight',
    'KeyB',
    'Space',
  ]
  window.onkeydown = (e) => {
    if ((!sim.ready && !sim.menu) || e.metaKey || e.altKey || (e.ctrlKey && e.code !== 'ControlLeft')) return
    if (sim.normalFlight?.transition && e.code !== 'KeyR') return
    if (e.code === 'Escape' && sim.panel) {
      if (!e.repeat) sim.close()
      return
    }
    if (sim.menu) {
      if (!sim.panel && e.code === 'Escape' && !e.repeat) sim.menuBack()
      return
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
    if (flightKeys.includes(e.code)) e.preventDefault()
    if (e.repeat) return
    if (sim.panel) {
      if (sim.panel === 'pause' && (e.code === 'KeyP' || e.code === 'Space')) sim.start()
      else if ((e.code === 'KeyK' && sim.panel === 'controls') || (e.code === 'KeyM' && sim.panel === 'map'))
        sim.close()
      else if (e.code === 'KeyR') sim.restart()
      return
    }
    if (flightKeys.includes(e.code)) {
      if (!sim.running) {
        sim.start()
        if (e.code === 'Space') return
      }
      sim.f.keys.add(e.code)
    } else sim.action(e.code)
  }
  window.onkeyup = (e) => sim.f.keys.delete(e.code)
  const visibility = () => {
    if (document.hidden) pauseForInterruption()
    sim.redraw()
  }
  window.addEventListener('blur', pauseForInterruption)
  window.addEventListener('pagehide', pauseForInterruption)
  document.addEventListener('visibilitychange', visibility)
  return () => {
    window.onkeydown = window.onkeyup = null
    window.removeEventListener('blur', pauseForInterruption)
    window.removeEventListener('pagehide', pauseForInterruption)
    document.removeEventListener('visibilitychange', visibility)
  }
}
export function mouse(canvas: HTMLElement) {
  let anchor: number | null = null,
    x = 0,
    y = 0
  canvas.onpointerdown = (e) => {
    if (sim.panel) {
      sim.close()
      return
    }
    if (sim.menu || anchor !== null) return
    anchor = e.pointerId
    x = e.clientX
    y = e.clientY
    canvas.setPointerCapture(anchor)
  }
  canvas.onpointermove = (e) => {
    if (e.pointerId !== anchor || sim.panel || sim.menu) return
    const dx = e.clientX - x,
      dy = e.clientY - y
    x = e.clientX
    y = e.clientY
    if (sim.view === 'Cockpit') {
      const gain = (2.4 * sim.zoom) / Math.min(canvas.clientWidth, canvas.clientHeight)
      sim.angle = clamp(sim.angle - dx * gain, -2.45, 2.45)
      sim.elevation = clamp(sim.elevation - dy * gain, -1.22, 1.58)
      sim.redraw()
      return
    }
    sim.intro = false
    sim.align = 0
    sim.view = 'Orbit'
    sim.angle -= dx * 0.006
    sim.elevation = clamp(sim.elevation + dy * 0.005, -1.2, 1.46)
    sim.dirty()
  }
  canvas.onlostpointercapture = () => (anchor = null)
  canvas.ondblclick = () => {
    if (sim.view === 'Cockpit' && !sim.panel) sim.camera('Cockpit')
  }
  canvas.onwheel = (e) => {
    if (sim.menu || sim.panel) return
    const zoom = sim.zoom * Math.exp(e.deltaY * 0.0008)
    sim.zoom = sim.view === 'Cockpit' ? clamp(zoom, 0.32, 1.35) : clamp(zoom, 0.55, 3)
    sim.dirty()
  }
}

import { Flight } from './flight'
import { FollowCamera } from './followCamera'
import type { PerspectiveCamera, WebGLRenderer } from 'three'
import { S, clamp, type Field } from './world'
import type { Images } from './terrain'
import type { PlaneData } from './plane'
import { starterModel, type Model } from './aircraft'
import { preferences, savePreferences } from './preferences'
import { airborne, changeAirport, groundStarts, startsAt, type FlightStart } from './starts'
import { NormalFlight } from './normalFlight'
import { planRoute, type Route } from './routes'
import { defaultTime, FlightClock } from './time'
import { FlightRecorder, sampleTime, type Replay } from './replay'
import { statsFor } from './stats'

const views = ['Orbit', 'Chase', 'Cockpit', 'Wing', 'Flyby', 'Map'] as const
type CameraView = (typeof views)[number]
export type MenuPanel = 'options' | 'settings' | 'controls' | 'downloads' | 'install' | 'account' | 'credits'
export type Panel = MenuPanel | 'weather' | 'pause' | 'reset' | 'end'
export type MenuStep =
  | 'mode'
  | 'normal'
  | 'canary-airports'
  | 'takeoff'
  | 'destination'
  | 'landing'
  | 'route'
  | 'route-map'
  | 'free'
  | 'free-kind'
  | 'free-spot'
  | 'free-ready'
  | 'obstacle'
  | 'free-map'
  | 'scenarios'
  | 'scenario-ready'
  | 'time'
export type Player = { id: string; displayName: string }
const guestRunway = startsAt(S, 'Runway')[0]

export function guestFlight(plan: FlightStart | Route, model: Model, obstacle?: Model) {
  if (model !== starterModel || (obstacle && obstacle !== starterModel)) return false
  if ('gates' in plan)
    return (
      plan.start.field === S &&
      plan.landing.field === S &&
      plan.destination === S &&
      !plan.gates.some((gate) => gate.entry)
    )
  if (plan.field !== S || plan.kind === 'water') return false
  return plan.kind !== 'approach' || plan.runway.field === S
}

export const sim = {
  // Start with guest access even if this device remembers a signed-in pilot's jet.
  player: null as Player | null,
  stats: statsFor(),
  get signedIn() {
    return !!this.player
  },
  f: new Flight(starterModel),
  recorder: new FlightRecorder(),
  replay: undefined as Replay | undefined,
  get displayedFlight(): Flight {
    return this.replay?.flight ?? this.f
  },
  get displayedRoute() {
    return this.replay?.route ?? this.normalFlight
  },
  startMinutes: defaultTime,
  clock: new FlightClock(),
  get localTime() {
    return this.clock.minutes(this.startMinutes)
  },
  images: {} as Images,
  buildings: undefined as Float32Array | undefined,
  geos: {} as Partial<Record<Model, PlaneData>>,
  menu: 'mode' as MenuStep | '',
  menuHistory: [] as MenuStep[],
  menuFrame: undefined as { top: number; height: number } | undefined,
  weatherFrame: undefined as { height: number; progress: number; dismiss: () => void } | undefined,
  departure: guestRunway,
  runwayObstacle: undefined as Flight | undefined,
  get airStart() {
    return (
      airborne.find((start) => start.field === this.departure.field) ??
      airborne.find((start) => start.field.island)!
    )
  },
  route: planRoute(guestRunway, guestRunway),
  canVisit(field: Field) {
    return this.signedIn || field === S
  },
  canUse(model: Model) {
    return this.signedIn || model === starterModel
  },
  setPlayer(player: Player | null) {
    const changed = this.player?.id !== player?.id
    this.player = player
    if (changed) {
      const runway = player ? groundStarts[0] : guestRunway
      this.departure = runway
      this.startMinutes = defaultTime
      this.route = planRoute(runway, runway)
      if (!this.menu) this.mainMenu()
      this.stats = statsFor(player?.id)
      this.stats.retry()
      this.menu = 'mode'
      this.menuHistory.length = 0
      this.resetPreview(player ? preferences.model : starterModel)
    }
    this.dirty()
  },
  selectDeparture(field: Field) {
    if (!this.canVisit(field)) return
    if (this.departure.field !== field) {
      this.departure = changeAirport(this.departure, field)
      this.route = planRoute(startsAt(field, 'Runway')[0], this.route.landing)
    }
    this.dirty()
  },
  normalFlight: undefined as NormalFlight | undefined,
  ready: false,
  loadingValley: true,
  running: false,
  controlPrompt: null as 'pending' | 'ready' | null,
  get waitingForControls() {
    return !this.menu && !!this.controlPrompt
  },
  panels: [] as Panel[],
  get panel() {
    return this.panels.at(-1)
  },
  get menuPanel() {
    const panel = this.panel
    return this.menu && panel !== 'weather' && panel !== 'pause' && panel !== 'reset' && panel !== 'end'
      ? panel
      : undefined
  },
  closeOptions() {
    if (!this.menuPanel) return
    this.panels.length = 0
    this.dirty()
  },
  view: 'Chase' as CameraView,
  follow: new FollowCamera(),
  get fixedCockpit() {
    return this.view === 'Cockpit' && this.f.model !== '172'
  },
  mapReturnView: 'Chase' as Exclude<CameraView, 'Map'>,
  angle: 0,
  elevation: 0.165,
  zoom: 1,
  resetId: 0,
  hidden: false,
  muted: preferences.muted,
  quality: preferences.quality,
  adaptive: preferences.adaptive,
  battery: preferences.battery,
  volume: preferences.volume,
  shake: preferences.shake,
  clouds: preferences.clouds,
  remember() {
    savePreferences(this)
    this.dirty()
  },
  redraw: () => {},
  drawHud: undefined as
    ((camera: PerspectiveCamera, width: number, height: number, gl: WebGLRenderer) => void) | undefined,
  dirty: () => {},
  sound: () => {},
  notify: () => {},
  mainMenu() {
    this.stats.save()
    this.replay = undefined
    this.recorder.clear()
    this.clock.reset()
    this.menu = 'mode'
    this.menuHistory.length = 0
    this.running = this.hidden = false
    this.panels.length = 0
    this.normalFlight = this.runwayObstacle = undefined
    this.resetPreview(this.f.model)
    this.camera('Orbit')
  },
  menuNext(step: MenuStep) {
    if (!this.menu || step === this.menu) return
    this.menuHistory.push(this.menu)
    this.menu = step
    this.dirty()
  },
  menuBack() {
    if (!this.menu) return
    this.menu = this.menuHistory.pop() ?? 'mode'
    this.dirty()
  },
  resetPreview(model: Model) {
    if (!this.menu || !this.canUse(model)) return
    // Flight.reset samples the ground. The menu can run before either map is available.
    this.f = new Flight(model)
    this.resetId++
  },
  preview(model: Model) {
    if (!this.menu || !this.canUse(model) || this.f.model === model) return
    this.resetPreview(model)
    preferences.model = model
    this.remember()
  },
  launch(start: FlightStart | Route, obstacle?: Model) {
    this.reset(start, this.f.model, obstacle)
  },
  restart() {
    this.reset(this.normalFlight?.route ?? this.f.scenario, this.f.model, this.runwayObstacle?.model)
  },
  reset(plan: FlightStart | Route, model?: Model, obstacle?: Model) {
    model ??= this.f.model
    if (!this.signedIn && !guestFlight(plan, model, obstacle)) return
    if (!('gates' in plan) && plan.field !== this.departure.field) this.selectDeparture(plan.field)
    if (this.menu) this.ready = false
    this.menu = ''
    this.normalFlight = 'gates' in plan ? new NormalFlight(plan) : undefined
    const start = 'gates' in plan ? plan.start : plan
    if (!this.normalFlight && 'd' in start) this.departure = start
    this.f.reset(start, model)
    this.stats.begin()
    this.clock.reset()
    this.replay = undefined
    this.recorder.clear()
    this.recorder.record(this.f, [], this.localTime, this.normalFlight)
    this.runwayObstacle = obstacle ? Flight.parkedAcross(start.field, obstacle) : undefined
    this.resetId++
    this.running = false
    this.panels.length = 0
    this.hidden = false
    this.camera(this.view === 'Cockpit' ? 'Cockpit' : 'Chase')
    this.start()
  },
  camera(view: CameraView, zoom = 1) {
    // The map shortcut restores the previous 3D view, including its aim and zoom.
    if (view === 'Map') {
      if (this.view !== 'Map') this.mapReturnView = this.view
      this.view = view
      this.dirty()
      return
    }
    if (view === 'Chase' && this.view === 'Orbit') this.follow.recenter()
    this.view = view
    this.angle = view === 'Orbit' ? 0.93 : 0
    const chase = this.normalFlight ? 0.11 : 0.165
    this.elevation = view === 'Orbit' ? 0.132 : view === 'Cockpit' ? 0 : chase
    this.zoom = zoom
    this.dirty()
  },
  get flying() {
    return !this.menu && this.running && !this.panel && !this.replay && this.ready && !this.normalFlight?.transition
  },
  liveCamera: undefined as {
    view: CameraView
    mapReturnView: Exclude<CameraView, 'Map'>
    angle: number
    elevation: number
    zoom: number
  } | undefined,
  openReplay() {
    if (!this.flying && this.panel !== 'pause') return
    const replay = this.recorder.playback(this.f, this.localTime, this.normalFlight)
    if (!replay) return
    this.stats.save()
    this.clock.setRunning(false)
    this.f.clearInputs()
    this.panels.length = 0
    const { view, mapReturnView, angle, elevation, zoom } = this
    this.liveCamera = { view, mapReturnView, angle, elevation, zoom }
    this.replay = replay
    this.dirty()
  },
  exitReplay() {
    if (!this.replay) return
    this.replay = undefined
    Object.assign(this, this.liveCamera)
    this.open('pause')
  },
  start() {
    if (this.menu || this.replay || this.f.limit || this.waitingForControls) return
    this.running = true
    this.panels.length = 0
    this.clock.setRunning(this.flying)
    this.sound()
    this.dirty()
  },
  open(p: Panel) {
    if (p === 'weather' && !this.menu) return
    if (this.panel === 'reset' || this.panel === 'end') return
    this.stats.save()
    this.f.clearInputs()
    this.panels.push(p)
    this.clock.setRunning(false)
    this.dirty()
  },
  close() {
    if (this.panel === 'pause' && this.f.limit) return
    // Keep the menu inert and focus inside Weather until its exit finishes.
    if (this.panel === 'weather' && this.weatherFrame?.progress) return this.weatherFrame.dismiss()
    this.panels.pop()
    this.clock.setRunning(this.flying)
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
  action(code: string): void {
    const f = this.displayedFlight
    const replay = this.replay
    if (replay && !['KeyC', 'KeyI', 'KeyM'].includes(code)) {
      switch (code) {
        case 'KeyJ':
        case 'Escape':
          return this.exitReplay()
        case 'Space':
        case 'KeyP':
          replay.toggle()
          break
        case 'Home':
        case 'End':
          replay.seek(code === 'Home' ? 0 : replay.duration)
          break
        case 'ArrowLeft':
        case 'ArrowRight':
          replay.seek(replay.position + (code === 'ArrowLeft' ? -1 : 1))
          break
        case 'Comma':
        case 'Period':
          replay.seek(replay.position + (code === 'Comma' ? -sampleTime : sampleTime))
          break
        default:
          return
      }
      return this.dirty()
    }
    switch (code) {
      case 'KeyJ':
        return this.openReplay()
      case 'KeyC': {
        const next = views[(views.indexOf(this.view) + 1) % views.length]
        return this.camera(f.crashed && next === 'Cockpit' ? 'Wing' : next)
      }
      case 'KeyI':
        if (!f.crashed) this.camera(this.view === 'Cockpit' ? 'Chase' : 'Cockpit')
        return
      case 'KeyR':
        return this.open('reset')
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
        if (this.view !== 'Map') return this.camera('Map')
        if (f.crashed && this.mapReturnView === 'Cockpit') return this.camera('Chase')
        this.view = this.mapReturnView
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
        if (!f.spec.speedBrakes) return f.message('No speed brakes')
        f.spoiler = !f.spoiler
        break
      case 'KeyT':
        f.holdReverse('keyboard')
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
  sim.f.clearInputs()
  if (sim.replay) {
    sim.replay.playing = false
    return sim.dirty()
  }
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
    if (sim.waitingForControls) return
    if ((!sim.ready && !sim.menu) || e.metaKey || e.altKey || (e.ctrlKey && e.code !== 'ControlLeft')) return
    if (sim.normalFlight?.transition && e.code !== 'KeyR' && sim.panel !== 'reset') return
    if (e.code === 'Escape' && sim.panel) {
      if (!e.repeat) sim.close()
      return
    }
    if (sim.menu) {
      if (!sim.panel && e.code === 'Escape' && !e.repeat) sim.menuBack()
      return
    }
    if (sim.replay) {
      if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
      const seek = ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Comma', 'Period'].includes(e.code)
      if (seek || e.code === 'Space') e.preventDefault()
      if (!e.repeat || seek) sim.action(e.code)
      return
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
    if (flightKeys.includes(e.code)) e.preventDefault()
    if (e.repeat) return
    if (sim.panel) {
      if (sim.panel === 'pause' && (e.code === 'KeyP' || e.code === 'Space')) sim.start()
      else if (sim.panel === 'pause' && e.code === 'KeyJ') sim.openReplay()
      else if (e.code === 'KeyK' && sim.panel === 'controls') sim.close()
      else if (e.code === 'KeyR') sim.action(e.code)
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
  window.onkeyup = (e) => {
    sim.f.keys.delete(e.code)
    if (e.code === 'KeyT') {
      sim.f.releaseReverse('keyboard')
      sim.dirty()
    }
  }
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
  const pointers: PointerEvent[] = []
  let glance = false
  function zoomBy(factor: number) {
    const zoom = sim.zoom * factor
    sim.zoom = sim.view === 'Cockpit' ? clamp(zoom, 0.32, 1.35) : clamp(zoom, 0.55, 3)
    sim.redraw()
  }
  function distance(a: PointerEvent, b: PointerEvent) {
    return Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY))
  }
  canvas.onpointerdown = (e) => {
    if (sim.waitingForControls) return
    if (sim.panel) {
      sim.close()
      return
    }
    if (sim.menu || sim.view === 'Map' || sim.fixedCockpit || pointers.length === 2) return
    if (pointers.length && (pointers[0].pointerType !== 'touch' || e.pointerType !== 'touch')) return
    glance = e.pointerType === 'mouse' && e.button === 2 && sim.view === 'Chase'
    canvas.setPointerCapture(e.pointerId)
    pointers.push(e)
  }
  canvas.onpointermove = (e) => {
    const index = pointers.findIndex((p) => p.pointerId === e.pointerId)
    if (index < 0) return
    const previous = pointers[index]
    pointers[index] = e
    if (sim.panel || sim.menu || sim.view === 'Map' || sim.fixedCockpit) return
    // Keep both positions current so either finger can resume dragging after a pinch.
    if (pointers.length === 2) {
      const other = pointers[1 - index]
      zoomBy(distance(previous, other) / distance(e, other))
      return
    }
    const dx = e.clientX - previous.clientX,
      dy = e.clientY - previous.clientY
    if (sim.view === 'Cockpit') {
      const gain = (2.4 * sim.zoom) / Math.min(canvas.clientWidth, canvas.clientHeight)
      sim.angle = clamp(sim.angle - dx * gain, -2.45, 2.45)
      sim.elevation = clamp(sim.elevation - dy * gain, -1.22, 1.58)
      sim.redraw()
      return
    }
    if (!dx && !dy) return
    const entering = sim.view !== 'Orbit'
    sim.follow.interrupt(sim)
    sim.view = 'Orbit'
    sim.angle -= dx * 0.006
    sim.elevation = clamp(sim.elevation + dy * 0.005, -1.2, 1.46)
    if (entering) sim.dirty()
    else sim.redraw()
  }
  function release(e: PointerEvent) {
    const index = pointers.findIndex((p) => p.pointerId === e.pointerId)
    if (index < 0) return
    pointers.splice(index, 1)
    if (glance && sim.view === 'Orbit' && !sim.menu) sim.camera('Chase', sim.zoom)
    glance = false
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release
  canvas.oncontextmenu = (e) => {
    if (!sim.menu && (sim.view === 'Chase' || sim.view === 'Orbit')) e.preventDefault()
  }
  canvas.ondblclick = () => {
    if (sim.panel || sim.menu) return
    if (sim.view === 'Orbit' || sim.view === 'Chase') sim.camera('Chase')
    else if (sim.view === 'Cockpit' && !sim.fixedCockpit) sim.camera('Cockpit')
  }
  canvas.onwheel = (e) => {
    if (sim.menu || sim.panel || sim.view === 'Map' || sim.fixedCockpit) return
    zoomBy(Math.exp(e.deltaY * 0.0008))
  }
}

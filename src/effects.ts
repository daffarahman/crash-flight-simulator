import * as T from 'three'
import { type Effect } from './flight'
import { height, clamp } from './world'
import { sim } from './sim'

type Puff = {
  p: T.Vector3
  v: T.Vector3
  kind: number
  life: number
  age: number
  radius: number
  spin: number
  seed: number
}
const rand = () => Math.random() - 0.5

// Camera-facing puffs, with independent momentum, buoyancy and lifetimes.
// One draw call for sparks, dust, fire and smoke.
export function particles() {
  const max = 1900
  const state = () => ({ puffs: [] as Puff[], time: 0, intensity: 0, position: new T.Vector3() })
  const flight = state(), playback = state()
  const geometry = new T.InstancedBufferGeometry(),
    quad = new T.PlaneGeometry(2, 2)
  geometry.index = quad.index
  geometry.setAttribute('position', quad.attributes.position)
  const add = (name: string, n: number) => {
    const buf = new T.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name, buf)
    return buf
  }
  const center = add('center', 3),
    stats = add('stats', 4),
    velocity = add('velocity', 3),
    roll = add('roll', 1)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec3 center;
      attribute vec3 velocity;
      attribute vec4 stats;
      attribute float roll;
      varying vec4 s;
      varying vec2 point;
      void main(){
        s=stats;point=position.xy;
        float a=roll;
        vec2 q=position.xy*stats.y;
        if(stats.z==2.)q.x*=.12;
        vec4 p=viewMatrix*vec4(center,1.);
        if(stats.z==6.){
          vec2 v=(mat3(viewMatrix)*velocity).xy;
          vec2 dir=v/max(.001,length(v));
          p.xy+=dir*point.y*(stats.y+length(v)*.009)+vec2(-dir.y,dir.x)*q.x;
        }else p.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*q;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec4 s;
      varying vec2 point;
      float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
      float noise(vec2 v){
        vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float r=length(point),age=s.x;
        if(r>1.)discard;
        if(s.z==6.){gl_FragColor=vec4(.92,.98,1.,(1.-age)*(1.-r*r));return;}
        if(s.z==2.){gl_FragColor=vec4(1.,.45+.54*(1.-r),.16,1.-age);return;}
        vec2 u=point*2.85+s.w;
        float f=noise(u)*.51+noise(u*2.2)*.31+noise(u*5.)*.18;
        float alpha=(1.-smoothstep(.27,1.,r+(f-.5)*.53))*(1.-smoothstep(.29,1.,age));
        float light=point.y*.075+.23*f;
        vec3 c=vec3(.088,.097,.11)+light;
        if(s.z==0.){c+=vec3(.76);alpha*=.24;}
        if(s.z==1.){alpha*=.58;}
        if(s.z==4.){c=vec3(.49,.36,.23)+light;alpha*=.36;}
        if(s.z==5.){
          c=vec3(.73,.84,.89)+light;
          alpha*=.32*smoothstep(.22,.72,f*.58+noise(u*11.)*.42);
        }
        if(s.z==3.){
          float heat=clamp(1.68-age*2.2-f*.88-r*.4,0.,1.);
          vec3 flame=mix(vec3(.97,.23,.018),vec3(1.,.99,.61),heat*heat);
          c=mix(c,flame,smoothstep(.0,.33,heat));alpha*=.94;
        }
        gl_FragColor=vec4(c,alpha);
      }`,
  })
  const mesh = new T.Mesh(geometry, mat)
  mesh.frustumCulled = false
  mesh.renderOrder = 9
  const flash = new T.PointLight(0xff9b39, 0, 60)
  let id = -1, seed = 0
  // Seed each emission batch by flight time so a seek gives the same spray.
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const rand = () => random() - 0.5
  const spawn = (live: Puff[], e: Effect, k: number, count: number, spd: number, r: number, life: number) => {
    // A single collision can emit particles from two different aircraft.
    if (e.kind === 'burst' || e.kind === 'smoke' || e.kind === 'sparks') {
      r *= e.scale
      spd *= Math.sqrt(e.scale)
      if (k === 3) life *= Math.sqrt(e.scale)
    }
    for (let i = 0; i < count; i++) {
      const p = e.p.clone().add(new T.Vector3(rand(), 0.5 + rand(), rand()).multiplyScalar(r * 0.74))
      const v = new T.Vector3(rand() * 1.5, random(), rand() * 1.5).multiplyScalar(spd).add(e.v)
      live.push({
        p,
        v,
        kind: k,
        life: life * (0.65 + random() * 0.7),
        age: 0,
        radius: r * (0.7 + random() * 0.65),
        spin: rand() * 6,
        seed: random() * 53,
      })
    }
  }
  function emit(target: typeof flight, time: number, events: Effect[]) {
    const live = target.puffs
    seed = Math.round(time * 1e6)
    let blasts = 0
    for (const e of events) {
      if (e.kind === 'dust') spawn(live, e, 4, 2, 5, 1.55 * e.power, 2.45)
      if (e.kind === 'spray') {
        spawn(live, e, 5, 4, 7 * e.power, 1.14 * e.power, 1.36)
        spawn(live, e, 6, 6, 10 * e.power, 0.066 * e.power, 0.98)
      }
      if (e.kind === 'rubber') spawn(live, e, 0, 8, 2.7, 0.96, 2.2)
      if (e.kind === 'smoke') spawn(live, e, 1, 1, 4, 1.6 * e.power, 5.3)
      if (e.kind === 'sparks') spawn(live, e, 2, 6, 12, 0.41, 0.62)
      if (e.kind === 'burst' && blasts++ < 3) {
        spawn(live, e, 3, 22, 13, 4.2 * e.power, 1.52)
        spawn(live, e, 2, 36, 23, 0.65, 1.25)
        spawn(live, e, 1, 9, 8, 2.24, 6.2)
        target.position.copy(e.p)
        target.position.y += 2 * e.scale
        target.intensity = 1700 * e.power * e.scale ** 2
      }
    }
    if (live.length > max) live.splice(0, live.length - max)
  }
  function advance(target: typeof flight, time: number) {
    const live = target.puffs
    const dt = time - target.time
    target.time = time
    target.intensity *= Math.exp(-5 * dt)
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i]
      b.age += dt
      if (b.age >= b.life) {
        live.splice(i, 1)
        continue
      }
      b.p.addScaledVector(b.v, dt)
      if (b.kind === 6) {
        b.v.y -= 9.81 * dt
        b.v.multiplyScalar(Math.exp(-dt * 0.93))
      } else if (b.kind === 2) {
        b.v.y -= 14 * dt
        const h = height(b.p.x, b.p.z)
        if (b.p.y < h) {
          b.p.y = h
          b.v.y *= -0.33
        }
      } else {
        b.v.multiplyScalar(Math.exp(-dt * 1.65))
        b.v.y += dt * (b.kind === 5 ? -9.8 : b.kind === 4 ? 2.3 : b.kind === 0 ? 1.3 : 8)
        if (b.kind !== 5) b.v.x += dt * 3
      }
    }
  }
  function advanceReplay(time: number) {
    // After a seek there may be seconds between emissions. Keep gravity,
    // bounce and drag stable even when the next event is far away.
    while (playback.puffs.length && time - playback.time > 0.05)
      advance(playback, playback.time + 0.05)
    advance(playback, time)
  }
  function update(camera: T.Camera) {
    const f = sim.displayedFlight
    const replay = sim.replay
    const target = replay ? playback : flight
    if (id !== sim.resetId) {
      id = sim.resetId
      Object.assign(flight, state())
      Object.assign(playback, state())
    }
    const live = target.puffs
    if (replay) {
      const jump = f.elapsed - playback.time
      if (jump < 0 || jump > 0.35) {
        // No particle lives longer than 6.2 * 1.35 seconds.
        live.length = 0
        playback.intensity = 0
        playback.time = f.elapsed - 8.4
      }
      const batches = replay.effectsSince(playback.time)
      for (const { time, events } of batches) {
        advanceReplay(time)
        emit(playback, time, events)
      }
      advanceReplay(f.elapsed)
      sound.update(replay.playing && jump > 0 && jump <= 0.35 ? batches.flatMap((b) => b.events) : [])
    } else {
      sim.recorder.recordEffects(f)
      emit(flight, f.elapsed, f.effects)
      sound.update(f.effects)
      f.effects.length = 0
      advance(flight, f.elapsed)
      playback.puffs.length = 0
      playback.time = playback.intensity = 0
    }
    flash.intensity = target.intensity
    flash.position.copy(target.position)
    live.sort((a, b) => camera.position.distanceToSquared(b.p) - camera.position.distanceToSquared(a.p))
    live.forEach((b, i) => {
      const t = b.age / b.life
      center.setXYZ(i, b.p.x, b.p.y, b.p.z)
      velocity.setXYZ(i, b.v.x, b.v.y, b.v.z)
      stats.setXYZW(
        i,
        t,
        b.radius * (b.kind === 2 || b.kind === 6 ? 1 : 0.47 + Math.sqrt(t) * (b.kind === 1 ? 3.3 : 1.6)),
        b.kind,
        b.seed,
      )
      roll.setX(i, b.spin * (1 + t * 0.44))
    })
    geometry.instanceCount = live.length
    for (const b of [center, stats, velocity, roll]) b.needsUpdate = true
  }
  return { mesh, flash, update }
}

// Wheel spin-up has a short rubber squeal over the lower sound of the
// strut taking weight. Both use the same volume and mute path as the engine.
export function wheelSound(
  c: BaseAudioContext,
  output: AudioNode,
  noise: AudioBuffer,
  contact: Extract<Effect, { kind: 'touchdown' }>,
) {
  const t = c.currentTime
  const { power, nose, slip, scale } = contact
  const light = scale < 1
  const weight = (nose ? 0.46 : 1) * (light ? 0.72 : 1)
  function envelope(peak: number, attack: number, duration: number, sustain = 0) {
    const gain = c.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(peak * weight, t + attack)
    if (sustain) gain.gain.linearRampToValueAtTime(peak * weight * 0.56, t + sustain)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    gain.connect(output)
    return gain
  }
  const strut = c.createOscillator()
  const pitch = (light ? 1.4 : 1) * (nose ? 1.23 : 1)
  strut.frequency.setValueAtTime(132 * pitch, t)
  strut.frequency.exponentialRampToValueAtTime(51 * pitch, t + 0.11)
  strut.connect(envelope(0.1 + 0.29 * power, 0.03, 0.31))
  strut.start(t)
  strut.stop(t + 0.32)
  const rumble = c.createBufferSource()
  rumble.buffer = noise
  const low = c.createBiquadFilter()
  low.type = 'lowpass'
  low.frequency.value = 290 * pitch
  rumble.connect(low).connect(envelope(0.45 + 0.73 * power, 0.042, 0.42, 0.09))
  rumble.start(t, Math.random())
  rumble.stop(t + 0.43)

  // Only a tyre with appreciable slip chirps on pavement. A spinning
  // wheel touching down again makes a shorter, quieter sound.
  const speed = clamp((slip - 3) / 57)
  if (!speed) return
  const duration = (nose ? 0.16 : 0.23) + 0.26 * speed
  const tyre = c.createBufferSource()
  tyre.buffer = noise
  const squeal = c.createBiquadFilter()
  squeal.type = 'bandpass'
  squeal.Q.value = 12
  const peak = (light ? 1590 : 1260) + 170 * speed
  squeal.frequency.setValueAtTime(peak * 0.77, t)
  squeal.frequency.linearRampToValueAtTime(peak, t + 0.018)
  squeal.frequency.exponentialRampToValueAtTime(peak * 0.63, t + duration * 0.49)
  const gain = envelope(1.52 * Math.sqrt(speed), 0.012, duration, duration * 0.28)
  // A narrow, uneven tone under the noise gives the tyre its bite.
  const chirp = c.createOscillator()
  chirp.type = 'triangle'
  chirp.frequency.setValueAtTime(peak * 0.71, t)
  chirp.frequency.linearRampToValueAtTime(peak * 0.88, t + 0.024)
  chirp.frequency.linearRampToValueAtTime(peak * 0.83, t + 0.04)
  chirp.frequency.linearRampToValueAtTime(peak * 0.86, t + 0.056)
  chirp.frequency.exponentialRampToValueAtTime(peak * 0.52, t + duration * 0.56)
  chirp.connect(envelope(0.105 * speed, 0.015, duration * 0.75, duration * 0.22))
  chirp.start(t)
  chirp.stop(t + duration)
  tyre.connect(squeal).connect(gain)
  tyre.start(t, Math.random())
  tyre.stop(t + duration)
}

class Sound {
  context?: AudioContext
  master!: GainNode
  engine!: GainNode
  wind!: GainNode
  splash!: GainNode
  voices: OscillatorNode[] = []
  buffer!: AudioBuffer
  last = -10
  lastWheel = -10
  start() {
    if (sim.muted) return
    if (this.context) {
      void this.context.resume()
      return
    }
    const c = (this.context = new AudioContext())
    this.master = c.createGain()
    this.master.gain.value = 0
    this.master.connect(c.destination)
    this.engine = c.createGain()
    this.engine.connect(this.master)
    this.wind = c.createGain()
    this.wind.connect(this.master)
    for (let i = 0; i < 6; i++) {
      const o = c.createOscillator()
      o.type = i < 2 ? 'triangle' : 'sine'
      o.connect(this.engine)
      o.start()
      this.voices.push(o)
    }
    const b = (this.buffer = c.createBuffer(1, c.sampleRate * 3, c.sampleRate))
    const data = b.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = rand() * 2
    const n = c.createBufferSource(),
      low = c.createBiquadFilter()
    low.type = 'lowpass'
    low.frequency.value = 720
    n.buffer = b
    n.loop = true
    n.connect(low)
    low.connect(this.wind)
    this.splash = c.createGain()
    this.splash.gain.value = 0
    const wash = c.createBiquadFilter()
    wash.type = 'lowpass'
    wash.frequency.value = 3100
    n.connect(wash)
    wash.connect(this.splash)
    this.splash.connect(this.master)
    n.start()
  }
  update(fx: Effect[]) {
    const c = this.context
    if (!c) return
    const t = c.currentTime,
      f = sim.displayedFlight,
      thrust = f.power
    const level = document.hidden ? 0 : sim.flying || sim.replay?.playing ? 1 : sim.menu && !sim.panel ? 0.35 : 0
    this.master.gain.setTargetAtTime(sim.muted ? 0 : sim.volume * level, t, 0.05)
    const engines = f.health.reduce((a, h) => a + h, 0) / f.health.length
    this.engine.gain.setTargetAtTime(f.crashed ? 0 : engines * (0.009 + 0.022 * thrust), t, 0.16)
    this.wind.gain.setTargetAtTime(0.05 + clamp(f.ias / 380) * 0.43 + thrust * 0.55, t, 0.18)
    const spray = fx.reduce((a, e) => (e.kind === 'spray' ? Math.max(a, e.power) : a), 0)
    this.splash.gain.setTargetAtTime(spray * 0.48, t, spray ? 0.045 : 0.32)
    for (const [i, o] of this.voices.entries())
      o.frequency.setTargetAtTime(
        (f.model === '172' ? [45, 46, 90, 135, 180, 225] : [51, 53, 103, 108, 483, 489])[i] * (0.55 + thrust),
        t,
        0.1,
      )
    if (t - this.lastWheel > 0.11) {
      // Combine simultaneous mains, then let the nose gear land separately.
      const wheel =
        fx.find((e) => e.kind === 'touchdown' && !e.nose) ?? fx.find((e) => e.kind === 'touchdown')
      if (wheel?.kind === 'touchdown') {
        wheelSound(c, this.master, this.buffer, wheel)
        this.lastWheel = t
      }
    }
    if (fx.length && t - this.last > 0.17) {
      const boom = fx.some((e) => e.kind === 'burst')
      if (!boom && !fx.some((e) => e.kind === 'sparks')) return
      this.last = t
      const n = c.createBufferSource(),
        g = c.createGain(),
        filter = c.createBiquadFilter()
      n.buffer = this.buffer
      n.playbackRate.value = boom ? 0.45 : 1
      filter.frequency.value = boom ? 420 : 1700
      g.gain.value = boom ? 2.1 : 0.36
      g.gain.exponentialRampToValueAtTime(0.001, t + (boom ? 2 : 0.48))
      n.connect(filter)
      filter.connect(g)
      g.connect(this.master)
      n.start(t)
      n.stop(t + 2)
    }
  }
}
export const sound = new Sound()
sim.sound = () => sound.start()
if (typeof document !== 'undefined')
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && sound.context)
      sound.master.gain.setTargetAtTime(0, sound.context.currentTime, 0.03)
  })

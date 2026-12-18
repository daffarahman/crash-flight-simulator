import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { base, startDownloads, useDownloads } from './downloads'
import { keyboard } from './sim'
import { HUD } from './Hud'

// Let the player set up a flight while the renderer and scenery load.
const loadView = () => import('./View')
const View = lazy(async () => ({ default: (await loadView()).View }))

function GraphicsNotice({ lost = false, failed = false }: { lost?: boolean; failed?: boolean }) {
  return (
    <div role="alert" className="loading graphics-error">
      <img src="/icon.svg" width="60" alt="" />
      <strong>
        {lost ? 'Restoring the 3D view…' : failed ? 'The game could not start' : 'WebGL 2 is unavailable'}
      </strong>
      <span>
        {lost
          ? 'The simulation is paused. If the view stays blank, reload to return to the main menu.'
          : failed
            ? 'Check your connection and reload the game.'
            : 'Enable hardware acceleration or try a browser with WebGL 2 support.'}
      </span>
      <button className="option active" onClick={() => location.reload()}>
        Reload game
      </button>
    </div>
  )
}

class ViewBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <GraphicsNotice failed /> : this.props.children
  }
}

function Game() {
  useDownloads()
  const [lost, setLost] = useState(false)
  const [supported] = useState(() => {
    const context = document.createElement('canvas').getContext('webgl2')
    context?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!context
  })
  useEffect(() => {
    if (!supported) return
    void loadView().catch(() => {}) // The boundary handles failures when React mounts the view.
    void startDownloads()
    return keyboard()
  }, [supported])
  if (!supported) return <GraphicsNotice />
  return (
    <div className="game">
      <Suspense fallback={null}>{base.loaded && <View setLost={setLost} />}</Suspense>
      <div inert={lost}>
        <HUD />
      </div>
      {lost && <GraphicsNotice lost />}
    </div>
  )
}

export function App() {
  return (
    <ViewBoundary>
      <Game />
    </ViewBoundary>
  )
}

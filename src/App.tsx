import { useEffect, useState } from 'react'
import { init, keyboard, sim } from './sim'
import { View } from './View'
import { HUD } from './Hud'
export function App() {
  const [n, set] = useState(0),
    [loaded, setLoaded] = useState<typeof sim>(),
    [error, fail] = useState(false)
  useEffect(() => {
    let cancelled = false
    init(set)
      .then(() => {
        if (cancelled) return
        keyboard()
        setLoaded(sim)
      })
      .catch((e) => {
        console.error(e)
        fail(true)
      })
    return () => {
      cancelled = true
    }
  }, [sim])
  return (
    <div className="game">
      {loaded === sim ? (
        <>
          <View />
          <HUD />
        </>
      ) : (
        <div className="loading">
          {error ? 'Could not load scenery. Reload to retry.' : 'Loading the French Alps'}
          <progress value={n} max={10} />
        </div>
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { CloudCheck, CloudOff, HardDrive, RefreshCw } from 'lucide-react'
import { aircraftFile, aircraft } from './aircraft'
import { sim } from './sim'
import { favoritePlane, flightDuration, type FlightTotals } from './stats'

export function StatsPanel() {
  const { stats } = sim
  const [total, setTotal] = useState<FlightTotals>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    stats.sync().then(
      (result) => active && setTotal(result),
      () => active && setFailed(true),
    )
    return () => {
      active = false
    }
  }, [stats, attempt])

  const values = failed ? stats.local : total
  if (!values) return <p role="status">Loading stats…</p>
  const favorite = favoritePlane(values)
  return (
    <>
      <dl className="pilot-stats">
        <div className="favorite-plane">
          <dt>Favorite airplane</dt>
          <dd>
            {favorite ? aircraft[favorite].name : 'No flights yet'}
            {favorite && <img src={'/preview-' + aircraftFile(favorite) + '.png'} alt="" draggable={false} />}
          </dd>
        </div>
        <div>
          <dt>Total flight time</dt>
          <dd>{flightDuration(values.flightMs)}</dd>
        </div>
        <div>
          <dt>Crashes</dt>
          <dd>{values.crashes.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Planes crashed into</dt>
          <dd>{values.planesHit.toLocaleString()}</dd>
        </div>
      </dl>
      <div className="stats-status" role="status">
        {failed ? (
          <>
            <CloudOff /> Sync failed. Showing this device only.
            <button
              onClick={() => {
                setFailed(false)
                setAttempt(attempt + 1)
              }}
            >
              <RefreshCw /> Retry
            </button>
          </>
        ) : stats.onlineAccount ? (
          <>
            <CloudCheck /> Synced across devices
          </>
        ) : (
          <>
            <HardDrive /> {stats.persistent ? 'Saved on this device' : 'This session only'}
          </>
        )}
      </div>
    </>
  )
}

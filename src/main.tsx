import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startLocalPilot } from './Account'
import { startPwa } from './pwa'
import './style.css'

startLocalPilot()
startPwa()
createRoot(document.querySelector('#root')!).render(<App />)

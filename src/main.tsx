import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startPwa } from './pwa'
import './style.css'

startPwa()
createRoot(document.querySelector('#root')!).render(<App />)

import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { ArrowLeft, CircleHelp, FileText, HardDriveDownload, Settings, X } from 'lucide-react'
import { Account, AccountButton } from './Account'
import { Controls } from './Controls'
import { Credits } from './Credits'
import { Downloads, InstallButton, InstallHelp, UpdateButton } from './Offline'
import { MenuSettings } from './Settings'
import { sim, type MenuPanel } from './sim'
import './gameMenu.css'

const pages = {
  account: { title: 'Player profile', Content: Account },
  settings: { title: 'Settings', Content: MenuSettings },
  controls: { title: 'Help', Content: Controls },
  downloads: { title: 'Downloads', Content: Downloads },
  credits: { title: 'Credits', Content: Credits },
  install: { title: 'Install game', Content: InstallHelp },
}

export function MenuHeader({ title, onClose }: { title: string; onClose?: () => void }) {
  return (
    <header>
      {sim.panels.length > 1 && (
        <button aria-label="Back" onClick={() => sim.close()}>
          <ArrowLeft /> <span>Back</span>
        </button>
      )}
      <h2>{title}</h2>
      {onClose && (
        <button aria-label="Close" onClick={onClose}>
          <X />
        </button>
      )}
    </header>
  )
}

export function GameMenu({ toggle }: { toggle: RefObject<HTMLButtonElement | null> }) {
  const page = sim.menuPanel
  const [previous, setPrevious] = useState<MenuPanel>()
  const root = useRef<HTMLElement>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    const screen = root.current
    if (page && screen) {
      // Reopening during the exit can have the same page but a new opener.
      if (page === previous && opener.current) return
      opener.current ??=
        document.activeElement instanceof HTMLButtonElement ? document.activeElement : toggle.current
      const tile = page === 'options' && screen.querySelector<HTMLElement>(`[data-page="${previous}"]`)
      const target = tile || screen
      target.focus({ preventScroll: true })
      setPrevious(page)
      return
    }
    if (!previous) return
    // Release the setup immediately. Only the inert outgoing view lingers.
    if (document.activeElement === document.body || screen?.contains(document.activeElement)) {
      const target = opener.current?.isConnected ? opener.current : toggle.current
      target?.focus({ preventScroll: true })
    }
    opener.current = null
    if (!screen || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPrevious(undefined)
      return
    }
    const exit = screen.animate([{ opacity: 0, translate: '0 18px' }], {
      duration: 150,
      easing: 'ease-in',
      fill: 'forwards',
    })
    exit.onfinish = () => setPrevious(undefined)
    return () => exit.cancel()
  }, [page, previous, toggle])

  const visible = page ?? previous
  if (!visible || (sim.panel && !page)) return null
  const frame = { id: 'game-options', ref: root, tabIndex: -1, inert: !page }
  if (visible === 'options')
    return (
      <section {...frame} aria-label="Game options" className="options-grid">
        <AccountButton />
        <button data-page="settings" title="Settings" onClick={() => sim.open('settings')}>
          <Settings /> Settings
        </button>
        <button data-page="controls" title="Help" onClick={() => sim.open('controls')}>
          <CircleHelp /> Help
        </button>
        <button data-page="downloads" title="Downloads" onClick={() => sim.open('downloads')}>
          <HardDriveDownload /> Downloads
        </button>
        <button data-page="credits" title="Credits" onClick={() => sim.open('credits')}>
          <FileText /> Credits
        </button>
        <InstallButton />
        <UpdateButton />
      </section>
    )

  const { title, Content } = pages[visible]
  return (
    <section {...frame} aria-label={title} className={'menu-screen ' + visible}>
      <MenuHeader title={title} onClose={() => sim.closeOptions()} />
      <div className="menu-content">
        <Content />
      </div>
    </section>
  )
}

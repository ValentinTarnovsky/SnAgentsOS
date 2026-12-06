import { useEffect, useState } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import { useT } from '@/i18n'

/**
 * Minimize, maximize/restore and close of a frameless window (the main title
 * bar and a Notes window's, app 2.14.0). Each acts on its own window: main
 * resolves the window from the sender. No-drag.
 */
export function WindowControls({ closeDisabled = false }: { closeDisabled?: boolean }) {
  const t = useT()
  const [maxed, setMaxed] = useState(false)

  useEffect(() => {
    window.snApi.window
      .isMaximized()
      .then(setMaxed)
      .catch(() => undefined)
    return window.snApi.window.onMaximizeChange(setMaxed)
  }, [])

  return (
    <>
      <button
        onClick={() => window.snApi.window.minimize()}
        title={t('titlebar.minimize')}
        className="flex w-11 items-center justify-center text-text-secondary transition-colors hover:bg-card hover:text-text-primary"
        data-window-minimize
      >
        <Minus size={15} />
      </button>
      <button
        onClick={() => window.snApi.window.maximize()}
        title={maxed ? t('titlebar.restore') : t('titlebar.maximize')}
        className="flex w-11 items-center justify-center text-text-secondary transition-colors hover:bg-card hover:text-text-primary"
        data-window-maximize
      >
        {maxed ? <Copy size={13} /> : <Square size={13} />}
      </button>
      <button
        onClick={() => !closeDisabled && window.snApi.window.close()}
        disabled={closeDisabled}
        title={t('titlebar.close')}
        className="flex w-11 items-center justify-center text-text-secondary transition-colors hover:bg-red-500 hover:text-white disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-text-secondary"
        data-window-close
      >
        <X size={16} />
      </button>
    </>
  )
}

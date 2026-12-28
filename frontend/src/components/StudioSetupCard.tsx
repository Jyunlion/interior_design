import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import { dismissSetupCard, setupCardDismissed, setupCardText, studioIncomplete, studioLink } from '../lib/studioProfile.ts'

type Props = { onShown?: (shown: boolean) => void }

function StudioSetupCard({ onShown }: Props) {
  const [visible, setVisible] = useState(false)

  useEffect(() => onShown?.(visible), [visible, onShown])

  useEffect(() => {
    if (setupCardDismissed()) {
      return
    }
    api
      .getStudio()
      .then((studio) => setVisible(studioIncomplete(studio)))
      .catch(() => setVisible(false))
  }, [])

  if (!visible) {
    return null
  }
  return (
    <div className="notice notice--warning stack" role="status">
      <p>{setupCardText}</p>
      <div className="button-row button-row--split">
        <Link className="button button--secondary" to={studioLink('/', 'payment')}>
          填工作室資料
        </Link>
        <button
          type="button"
          className="button button--quiet"
          onClick={() => {
            dismissSetupCard()
            setVisible(false)
          }}
        >
          不再提醒
        </button>
      </div>
    </div>
  )
}

export default StudioSetupCard

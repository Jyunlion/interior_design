import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { ShareCrewContentUpdate } from '../../api/types.ts'
import { changeSections, changesSeenLabel } from '../../lib/crewChanges.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/crew-changes.css'

const refreshed = '設計師剛剛又改了，已更新成最新的，請再看一次'

function CrewContentUpdate({ token, update, onUpdated }: UpdateProps & { update: ShareCrewContentUpdate }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reloadWhenChanged = useReloadWhenChanged()

  async function markSeen() {
    setBusy(true)
    try {
      const view = await api.confirmCrewChanges(token, update.seen)
      setError('')
      onUpdated(view)
    } catch (failure) {
      setError((await reloadWhenChanged(failure)) ? refreshed : errorMessage(failure))
    }
    setBusy(false)
  }

  return (
    <section className="crew-changes" aria-labelledby="crew-changes-title">
      <h2 id="crew-changes-title">設計師改了內容，和你上次看的不同</h2>
      {changeSections(update).map(({ key, name, lines }) => (
        <div key={key}>
          <h3>{name}</h3>
          <ul>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      ))}
      <ErrorText message={error} />
      <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => void markSeen()}>
        {changesSeenLabel}
      </button>
    </section>
  )
}

export default CrewContentUpdate

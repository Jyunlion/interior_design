import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { ShareCrewContentUpdate } from '../../api/types.ts'
import { type ChangeSection, changeSections, changesSeenLabel } from '../../lib/crewChanges.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/crew-changes.css'

const refreshed = '設計師剛剛又改了，已更新成最新的，請再看一次'

export function ChangeList({ sections }: { sections: ChangeSection[] }) {
  return sections.map(({ key, name, lines }) => (
    <div key={key}>
      <h3>{name}</h3>
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  ))
}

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

  const title = update.afterDone ? '您回報完工後，設計師又改了' : '設計師改了內容，和你上次看的不同'

  return (
    <section className="crew-changes" aria-labelledby="crew-changes-title">
      <h2 id="crew-changes-title">{title}</h2>
      <ChangeList sections={changeSections(update)} />
      {update.afterDone && <p>{update.outlets ? '牆還沒封的話先不要封。要不要回來補做，等設計師通知，或直接 LINE 問設計師。' : '要不要回來補做，等設計師通知，或直接 LINE 問設計師。'}</p>}
      <ErrorText message={error} />
      {update.seen && (
        <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => void markSeen()}>
          {changesSeenLabel}
        </button>
      )}
    </section>
  )
}

export default CrewContentUpdate

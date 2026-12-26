import { useState } from 'react'
import type { SharedPlan, ShareCrew, ShareCrewContentUpdate } from '../../api/types.ts'
import { type ChangeSection, changeSections, changesSeenLabel } from '../../lib/crewChanges.ts'
import { changedPlans } from '../../lib/pinChanges.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import SharedPlanButton from './SharedPlanButton.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/crew-changes.css'
import { crewShareApi } from '../../api/crewShare.ts'
import { errorMessage } from '../../api/request.ts'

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

type Props = UpdateProps & { update: ShareCrewContentUpdate; plans?: SharedPlan[]; drawings?: ShareCrew['drawings'] }

function CrewContentUpdate({ token, update, plans, drawings = [], onUpdated }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reloadWhenChanged = useReloadWhenChanged()

  async function markSeen() {
    setBusy(true)
    try {
      const view = await crewShareApi.confirmCrewChanges(token, update.seen)
      setError('')
      onUpdated(view)
    } catch (failure) {
      setError((await reloadWhenChanged(failure)) ? refreshed : errorMessage(failure))
    }
    setBusy(false)
  }

  const title = update.afterDone ? '您回報完工時還沒看到這次修改' : '設計師改了內容，和你上次看的不同'

  return (
    <section className="crew-changes" aria-labelledby="crew-changes-title">
      <h2 id="crew-changes-title">{title}</h2>
      <ChangeList sections={changeSections(update)} />
      {changedPlans(update.pins ?? []).map(({ documentId, title, pinIds }) => (
        <SharedPlanButton key={documentId} token={token} drawing={{ id: documentId, title, version: drawings.find(({ id }) => id === documentId)?.version ?? 1 }} plans={plans} changed={pinIds} />
      ))}
      {update.afterDone && <p>{update.outlets ? '牆還沒封的話先不要封。' : ''}要不要回來補做，等設計師通知，或直接 LINE 問設計師。</p>}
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

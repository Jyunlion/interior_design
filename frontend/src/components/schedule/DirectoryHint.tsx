import { useState } from 'react'
import type { CrewContact, CrewContactInput } from '../../api/types.ts'
import ErrorText from '../ErrorText.tsx'
import { crewsApi } from '../../api/crews.ts'
import { errorMessage } from '../../api/request.ts'

type HintProps = {
  contact: CrewContactInput
  onAdded: (contact: CrewContact) => void
  onDismissed: (name: string) => void
}

function DirectoryHint({ contact, onAdded, onDismissed }: HintProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function act(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  const detail = [contact.trades.join('、'), contact.phone].filter(Boolean).join('・')
  return (
    <li className="directory-hint">
      <p className="directory-hint__text">
        <strong>{contact.name}</strong> 還沒在師傅通訊錄
        {detail && <span className="muted">（{detail}）</span>}
      </p>
      <div className="button-row">
        <button
          type="button"
          className="button button--primary button--small"
          disabled={busy}
          aria-label={`把${contact.name}加入師傅通訊錄`}
          onClick={() => act(async () => onAdded(await crewsApi.createCrewContact(contact)))}
        >
          加入
        </button>
        <button
          type="button"
          className="button button--quiet button--small"
          disabled={busy}
          aria-label={`${contact.name}不用加入師傅通訊錄`}
          onClick={() => act(async () => {
            await crewsApi.dismissCrewName(contact.name)
            onDismissed(contact.name)
          })}
        >
          不用
        </button>
      </div>
      <ErrorText message={error} />
    </li>
  )
}

export default DirectoryHint

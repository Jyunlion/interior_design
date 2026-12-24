import { api } from '../api/client.ts'
import { caseStage } from '../lib/attention.ts'
import { useLoaded } from '../lib/useLoaded.ts'

function WhereFinishedCases({ onOpen }: { onOpen: () => void }) {
  const archived = useLoaded('finished-in-archive', () => api.listCases(true))
  const finished = archived.value?.filter((c) => caseStage(c) === 'done').length ?? 0
  if (finished === 0) {
    return archived.phase === 'loading' ? null : <p className="empty">這個階段沒有案件。</p>
  }
  return (
    <div className="stack">
      <p className="empty">已完工的 {finished} 案都在「已封存」。</p>
      <button type="button" className="button button--secondary" onClick={onOpen}>
        看已封存案件
      </button>
    </div>
  )
}

export default WhereFinishedCases

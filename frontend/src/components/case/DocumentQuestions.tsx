import { Suspense, useState } from 'react'
import type { ClientRequest } from '../../api/types.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ErrorText from '../ErrorText.tsx'
import { RequestItem } from './lazyTabs.ts'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import type { DocumentKind } from '../../lib/clientRequestNames.ts'
import { isListQuestion, questionTitle } from '../../lib/clientRequestNames.ts'

type Props = {
  caseId: number
  clientName?: string
  kind: DocumentKind
  documentId?: number
  replacedIds?: number[]
  versions?: { id: number; version: number }[]
  onChanged?: () => void
  onWaiting?: (count: number, askedOn: number[]) => void
}

const headings: Partial<Record<DocumentKind, string>> = { selections: '業主選之前的提問', meeting: '業主確認前的提問' }

const questionsAnchor = 'document-questions'

const noneReplaced: number[] = []

function DocumentQuestions({ caseId, clientName = '', kind, documentId, replacedIds = noneReplaced, versions = [], onChanged, onWaiting }: Props) {
  const askedOn = documentId ? [documentId, ...replacedIds].join() : ''
  const [questions, setQuestions] = useState<ClientRequest[]>([])
  const [shownIds, setShownIds] = useState<number[]>([])
  const [error, setError] = useState('')

  const { load } = useFreshLoad(
    `${caseId}:${kind}:${askedOn}`,
    () => casePageApi.listClientRequests(caseId),
    (listed) => {
      const documentIds = askedOn.split(',').map(Number)
      const asked = (Array.isArray(listed) ? listed : []).filter((request) => request.sourceKind === kind && (!askedOn || documentIds.includes(request.sourceId ?? 0)))
      const open = asked.filter((request) => request.status === 'received')
      const waiting = open.map((request) => request.id)
      setQuestions(asked)
      onWaiting?.(waiting.length, open.map((request) => request.sourceId ?? 0))
      setShownIds((shown) => [...new Set([...shown, ...waiting])])
    },
    (failure) => setError(errorMessage(failure)),
  )

  const shown = questions.filter((question) => shownIds.includes(question.id))
  if (shown.length === 0) {
    return <ErrorText message={error} />
  }
  const heading = isListQuestion({ sourceKind: kind }) ? '業主的提問' : (headings[kind] ?? '業主簽名前的提問')
  const answered = shown.every((question) => question.status !== 'received')
  return (
    <section id={questionsAnchor} className="stack" aria-label={heading}>
      <h2>
        {heading}{answered && <span className="muted">（已回覆）</span>}
      </h2>
      <ErrorText message={error} />
      <ul className="group">
        <Suspense>
          {shown.map((question) => (
            <RequestItem
              key={question.id}
              request={question}
              title={questionTitle(question, versions)}
              context={{ caseId, clientName, orders: [] }}
              onChanged={() => {
                load()
                onChanged?.()
              }}
            />
          ))}
        </Suspense>
      </ul>
    </section>
  )
}

export default DocumentQuestions

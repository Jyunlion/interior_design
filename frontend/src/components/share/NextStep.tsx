import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { api, ApiError } from '../../api/client.ts'
import { nextStep, type NextStep as Step } from '../../lib/clientTodoList.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { useProgressVisit } from '../../lib/progressVisit.ts'
import BackToProgress from './BackToProgress.tsx'
import DocumentLink from './DocumentLink.tsx'
import '../../styles/next-step.css'

type Left = { state: 'loading' | 'unknown' | 'closed' } | { state: 'known'; step: Step | null }

function StepText({ left }: { left: Left }) {
  if (left.state === 'loading') {
    return <p className="muted">正在看下一件…</p>
  }
  if (left.state !== 'known') {
    return null
  }
  if (!left.step) {
    return <p>目前沒有其他要您處理的事。</p>
  }
  const { title, detail, token } = left.step
  return (
    <>
      {token ? (
        <DocumentLink className="button button--primary button--block" token={token}>
          下一件：{title}
        </DocumentLink>
      ) : (
        <strong>下一件：{title}</strong>
      )}
      <p>{token ? detail : `${detail}。在進度頁回覆。`}</p>
    </>
  )
}

function NextStepCard({ progress }: { progress: string }) {
  const current = useParams().token ?? ''
  const [left, setLeft] = useState<Left>({ state: 'loading' })

  useEffect(() => {
    let shown = true
    const show = (next: Left) => shown && setLeft(next)
    api
      .getShareTodosLeft(progress)
      .then((todos) => show({ state: 'known', step: nextStep(todos, current, todayInTaipei()) }))
      .catch((failure) => show({ state: failure instanceof ApiError && (failure.status === 404 || failure.status === 410) ? 'closed' : 'unknown' }))
    return () => {
      shown = false
    }
  }, [progress, current])

  if (left.state === 'closed') {
    return null
  }
  const opensNext = left.state === 'known' && Boolean(left.step?.token)
  return (
    <section className="next-step stack no-print" aria-label="下一件事">
      <StepText left={left} />
      <BackToProgress token={progress} className={`button button--block ${opensNext ? 'button--secondary' : 'button--primary'}`} />
    </section>
  )
}

function NextStep() {
  const { token, here } = useProgressVisit()
  return token && !here ? <NextStepCard progress={token} /> : null
}

export default NextStep

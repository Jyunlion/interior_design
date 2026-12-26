import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { stepsLeft, type NextStep as Step } from '../../lib/clientTodoList.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { putOff, putOffIn, useProgressVisit } from '../../lib/progressVisit.ts'
import BackToProgress from './BackToProgress.tsx'
import DocumentLink from './DocumentLink.tsx'
import '../../styles/next-step.css'
import { shareApi } from '../../api/share.ts'
import { ApiError } from '../../api/request.ts'

type Left = { state: 'loading' | 'unknown' | 'closed' } | { state: 'known'; steps: Step[] }

const skipLabel = '先跳過，看下一件'

function StepText({ step }: { step: Step }) {
  const { title, detail, token } = step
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

function nothingNextText(skipped: number): string {
  return skipped > 0 ? `剩下 ${skipped} 件您先跳過了，有空再回進度頁處理。` : '目前沒有其他要您處理的事。'
}

function NextStepCard({ progress }: { progress: string }) {
  const current = useParams().token ?? ''
  const [left, setLeft] = useState<Left>({ state: 'loading' })
  const [skipped, setSkipped] = useState(() => putOffIn(progress))

  useEffect(() => {
    let shown = true
    const show = (next: Left) => shown && setLeft(next)
    shareApi
      .getShareTodosLeft(progress)
      .then((todos) => show({ state: 'known', steps: stepsLeft(todos, current, todayInTaipei()) }))
      .catch((failure) => show({ state: failure instanceof ApiError && (failure.status === 404 || failure.status === 410) ? 'closed' : 'unknown' }))
    return () => {
      shown = false
    }
  }, [progress, current])

  if (left.state === 'closed') {
    return null
  }
  const steps = left.state === 'known' ? left.steps : []
  const [step, ...later] = steps.filter(({ key }) => !skipped.has(key))

  function skip(key: string) {
    putOff(progress, key)
    setSkipped(putOffIn(progress))
  }

  return (
    <section className="next-step stack no-print" aria-label="下一件事">
      {left.state === 'loading' && <p className="muted">正在看下一件…</p>}
      {step && <StepText step={step} />}
      {left.state === 'known' && !step && <p>{nothingNextText(steps.length)}</p>}
      {step && later.length > 0 && (
        <button type="button" className="button button--quiet button--block" onClick={() => skip(step.key)}>
          {skipLabel}
        </button>
      )}
      <BackToProgress token={progress} className={`button button--block ${step?.token ? 'button--secondary' : 'button--primary'}`} />
    </section>
  )
}

function NextStep() {
  const { token, here } = useProgressVisit()
  if (token) {
    return here ? null : <NextStepCard progress={token} />
  }
  return <p className="muted no-print">還有其他事要回覆的話，請打開設計師傳給您的進度連結。</p>
}

export function SkipForNow() {
  const { token, here } = useProgressVisit()
  const current = useParams().token ?? ''
  const [skipping, setSkipping] = useState(false)
  if (!token || here) {
    return null
  }
  if (skipping) {
    return <NextStepCard progress={token} />
  }
  return (
    <button
      type="button"
      className="button button--quiet no-print"
      onClick={() => {
        putOff(token, current)
        setSkipping(true)
      }}
    >
      {skipLabel}
    </button>
  )
}

export default NextStep

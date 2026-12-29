import { useCallback, useEffect, useState } from 'react'
import { useLocation, useParams } from 'react-router'
import type { CaseEstimates, Estimate } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import EstimateBudget from '../components/EstimateBudget.tsx'
import EstimateEditor from '../components/EstimateEditor.tsx'
import EstimateSheet from '../components/EstimateSheet.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import PageHeader from '../components/PageHeader.tsx'
import SentShareCard from '../components/SentShareCard.tsx'
import StatusBadge from '../components/StatusBadge.tsx'
import TakenBackNotice from '../components/TakenBackNotice.tsx'
import WithdrawSent from '../components/WithdrawSent.tsx'
import { clientEstimate, estimateMessage } from '../lib/estimates.ts'
import { formatDate } from '../lib/format.ts'
import { openedLabel } from '../lib/linkOpens.ts'
import { messageWithLink } from '../lib/share.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { casePageApi } from '../api/casePage.ts'
import { casesApi } from '../api/cases.ts'
import { estimatesApi } from '../api/estimates.ts'
import { errorMessage } from '../api/request.ts'
import { rangeText, estimateStatus } from '../lib/estimateStatus.ts'
import { useLinkOpens } from '../lib/useLinkOpens.ts'

function OlderEstimates({ estimates }: { estimates: Estimate[] }) {
  if (estimates.length === 0) {
    return null
  }
  return (
    <details>
      <summary>舊版（{estimates.length}）</summary>
      <ul className="group">
        {estimates.map((estimate) => (
          <li key={estimate.id} className="group__item">
            <span className="group__title">
              第 {estimate.version} 版・{estimate.givenAt ? formatDate(estimate.givenAt) : '沒傳給業主'}
            </span>
            <span>{rangeText(estimate.total)}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

const sampleRows: SketchRow[] = [
  { name: '拆除', detail: '依 3 件舊案', end: '8 – 12 萬' },
  { name: '泥作', detail: '依 3 件舊案', end: '22 – 28 萬' },
  { name: '木作', detail: '自己填', end: '35 – 45 萬' },
  { name: '總價範圍', end: '65 – 85 萬' },
]

function EstimatePage() {
  const caseId = Number(useParams().caseId)
  const startNow = Boolean((useLocation().state as { startEstimate?: boolean } | null)?.startEstimate)
  const [loaded, setLoaded] = useState<CaseEstimates | null>(null)
  const caseInfo = useLoaded(`case:${caseId}`, () => casePageApi.getCase(caseId))
  const caseData = caseInfo.value
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [takenBackId, setTakenBackId] = useState(0)
  const findOpen = useLinkOpens(caseId)

  const load = useCallback(async () => {
    const found = await casePageApi.listEstimates(caseId)
    if (found.estimates.length === 0 && startNow) {
      return { ...found, estimates: [await estimatesApi.start(caseId)] }
    }
    return found
  }, [caseId, startNow])

  useEffect(() => {
    let active = true
    const fail = (failure: unknown) => active && setError(errorMessage(failure))
    load()
      .then((found) => active && setLoaded(found))
      .catch(fail)
    return () => {
      active = false
    }
  }, [caseId, load])

  async function act(change: () => Promise<unknown>) {
    setBusy(true)
    try {
      await change()
      setLoaded(await casePageApi.listEstimates(caseId))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function recordGiven(token: string) {
    return act(() => casesApi.recordShareLinkSent(token))
  }

  function takeBack(id: number) {
    return act(async () => {
      await estimatesApi.withdraw(id)
      setTakenBackId(id)
    })
  }

  const backTo = `/cases/${caseId}?tab=quotes`
  if (!loaded) {
    return (
      <main className="page">
        <PageHeader title="概算" backTo={backTo} />
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const [latest, ...older] = loaded.estimates
  if (!latest) {
    return (
      <main className="page page--with-bar">
        <PageHeader title="概算" backTo={backTo} />
        <p className="muted">{caseData?.name}</p>
        <EmptySketch title="還沒有概算" rows={sampleRows} />
        <ErrorText message={error || caseInfo.error} />
        <ActionBar>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void act(() => estimatesApi.start(caseId))}>
            開始抓概算
          </button>
        </ActionBar>
      </main>
    )
  }

  const title = `概算（第 ${latest.version} 版）`
  if (latest.status === 'draft') {
    return (
      <main className="page page--with-bar">
        <PageHeader title={title} backTo={backTo} />
        <p className="row">
          <StatusBadge status="draft" />
          <span className="muted">{caseData?.name}</span>
        </p>
        <ErrorText message={error || caseInfo.error} />
        {takenBackId === latest.id && <TakenBackNotice resendLabel="傳給業主" />}
        <EstimateEditor
          key={latest.id}
          estimate={latest}
          budget={loaded.budget}
          budgetText={loaded.budgetText}
          onSent={(sent) => setLoaded({ ...loaded, estimates: [sent, ...older] })}
          onDeleted={() => setLoaded({ ...loaded, estimates: older })}
        />
        <OlderEstimates estimates={older} />
      </main>
    )
  }

  const token = latest.shareToken ?? ''
  const given = estimateStatus(latest)
  const message = estimateMessage(caseData ?? { name: '', clientName: '' }, latest)
  return (
    <main className="page page--with-bar">
      <PageHeader title={title} backTo={backTo} />
      <SentShareCard
        status={given.status}
        statusLabel={given.label}
        token={token}
        message={message}
        needs={[caseInfo]}
        opened={latest.givenAt ? openedLabel(findOpen('estimate', latest.id)) : ''}
        onShared={() => void recordGiven(token)}
      />
      <ErrorText message={error || caseInfo.error} />
      <EstimateBudget total={latest.total} taxRate={latest.taxRate} budget={loaded.budget} budgetText={loaded.budgetText} />
      <EstimateSheet estimate={clientEstimate(latest)} />
      <OlderEstimates estimates={older} />
      <WithdrawSent document="概算" resendLabel="傳給業主" onWithdraw={() => void takeBack(latest.id)} />
      <ActionBar>
        <button type="button" className="button button--secondary" disabled={busy} onClick={() => void act(() => estimatesApi.start(caseId))}>
          改成第 {latest.version + 1} 版
        </button>
        <LineShareLink className="button button--line" message={messageWithLink(message, token)} needs={[caseInfo]} onShared={() => void recordGiven(token)}>
          傳到 LINE
        </LineShareLink>
      </ActionBar>
    </main>
  )
}

export default EstimatePage

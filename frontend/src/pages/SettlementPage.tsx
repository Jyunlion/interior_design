import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { api, errorMessage, signatureUrl } from '../api/client.ts'
import type { Case, SettlementOverview } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ClientRefunds from '../components/ClientRefunds.tsx'
import ClientWaitReminder from '../components/ClientWaitReminder.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import SettlementStatement from '../components/SettlementStatement.tsx'
import ShareActions from '../components/ShareActions.tsx'
import SignatureImage from '../components/SignatureImage.tsx'
import { daysWaitingSince, settlementReminderMessage, waitedTooLong } from '../lib/clientReminders.ts'
import { formatDateTime, todayInTaipei } from '../lib/format.ts'
import { openedLabel, useLinkOpens } from '../lib/linkOpens.ts'
import { issueLabel, settlementMessage, settlementState } from '../lib/settlement.ts'
import { shareUrl } from '../lib/share.ts'

function SettlementStatus({ caseId, overview }: { caseId: number; overview: SettlementOverview }) {
  const latest = overview.latest
  const findOpen = useLinkOpens(caseId)
  if (!latest) {
    return <p className="hint">核對下面的金額後，產生連結傳給業主確認，收尾款就有依據。</p>
  }
  switch (settlementState(latest)) {
    case 'confirmed':
      return (
        <div className="stack">
          <p className="notice">
            {latest.confirmedBy} 已於 {formatDateTime(latest.confirmedAt)} 確認第 {latest.version} 版結算單
          </p>
          {latest.signed && <SignatureImage src={signatureUrl('settlement', latest.id)} name={latest.confirmedBy} />}
        </div>
      )
    case 'reconfirm':
      return (
        <p className="notice notice--warning" role="status">
          結算單已變動，需重新確認：{latest.confirmedBy} 確認第 {latest.version} 版之後，金額或收款紀錄有變動。
        </p>
      )
    case 'outdated':
      return (
        <p className="notice notice--warning" role="status">
          結算單已變動，業主還沒確認第 {latest.version} 版，請更新後再傳一次。
        </p>
      )
    default:
      return (
        <p className="muted">
          第 {latest.version} 版等業主確認・{openedLabel(findOpen('settlement', latest.id))}
        </p>
      )
  }
}

function SettlementPage() {
  const caseId = Number(useParams().caseId)
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [overview, setOverview] = useState<SettlementOverview | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    Promise.all([api.getCase(caseId), api.getSettlement(caseId)])
      .then(([loadedCase, loaded]) => {
        setCaseData(loadedCase)
        setOverview(loaded)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  useEffect(load, [load])

  const reloadSettlement = useCallback(
    () =>
      api
        .getSettlement(caseId)
        .then(setOverview)
        .catch((failure) => setError(errorMessage(failure))),
    [caseId],
  )

  async function issue() {
    setBusy(true)
    try {
      const record = await api.issueSettlement(caseId)
      setOverview((current) => current && { ...current, latest: record })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  async function recordReminder(id: number) {
    try {
      const record = await api.recordSettlementReminder(id)
      setOverview((current) => current && { ...current, latest: record })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const latest = overview?.latest ?? null
  const state = settlementState(latest)
  const canShare = latest?.shareToken && (state === 'waiting' || state === 'confirmed')
  const waitingDays = latest && latest.shareToken && state === 'waiting' ? daysWaitingSince(latest.issuedAt, todayInTaipei()) : null
  return (
    <main className="page page--with-bar">
      <PageHeader title="結算單" backTo={`/cases/${caseId}?tab=payments`} />
      {caseData && <p className="muted">{caseData.name}</p>}
      <ErrorText message={error} />
      {overview && !overview.ready && <p className="hint">業主確認報價後才能產生結算單。</p>}
      {overview?.ready && (
        <>
          <SettlementStatus caseId={caseId} overview={overview} />
          {canShare && caseData && latest && (
            <ShareActions
              token={latest.shareToken}
              title={state === 'confirmed' ? '業主已確認，可再傳一次留存' : '傳給業主確認結算金額'}
              message={settlementMessage(caseData, latest.settlement)}
            />
          )}
          {caseData && latest && waitingDays !== null && waitedTooLong(waitingDays) && (
            <ClientWaitReminder
              label="結算單簽名提醒"
              waiting={`結算單傳出 ${waitingDays} 天，業主還沒簽名確認`}
              message={settlementReminderMessage(caseData, latest.settlement.dueNow, shareUrl(latest.shareToken))}
              lastRemindedAt={latest.lastRemindedAt}
              remindCount={latest.remindCount}
              onRemind={() => void recordReminder(latest.id)}
            />
          )}
          <SettlementStatement settlement={overview.current} refunds={overview.refunds} />
          {caseData && <ClientRefunds caseData={caseData} overview={overview} shareToken={latest?.shareToken ?? ''} onChanged={reloadSettlement} />}
          <p className="hint">只列報價、已簽認的變更單與收款紀錄，不含成本與毛利。確認後內容會鎖定，之後有變動要再產生新版；退款記在結算單之後，不用重新確認。</p>
        </>
      )}
      {overview?.ready && state !== 'waiting' && state !== 'confirmed' && (
        <ActionBar>
          <button type="button" className="button button--primary" disabled={busy} onClick={issue}>
            {issueLabel(latest)}
          </button>
        </ActionBar>
      )}
    </main>
  )
}

export default SettlementPage

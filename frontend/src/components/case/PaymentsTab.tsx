import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, LinkOpen, MilestoneInput, PaymentMilestone, Payments } from '../../api/types.ts'
import { formatDate, formatMoney, parseMoney, runningTotals, todayInTaipei } from '../../lib/format.ts'
import { openedLabel, useLinkOpens } from '../../lib/linkOpens.ts'
import { paymentMessage } from '../../lib/payments.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import AdjustmentList from '../AdjustmentList.tsx'
import Money from '../Money.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'
import TapeMeasure from '../TapeMeasure.tsx'

type Props = { caseData: Case; onChanged: () => void }

type DraftMilestone = { name: string; amount: string }

function toDrafts(inputs: MilestoneInput[]): DraftMilestone[] {
  return inputs.map((input) => ({ name: input.name, amount: String(input.amount) }))
}


function PaymentsTab({ caseData, onChanged }: Props) {
  const [payments, setPayments] = useState<Payments | null>(null)
  const [drafts, setDrafts] = useState<DraftMilestone[]>([])
  const [error, setError] = useState('')
  const findOpen = useLinkOpens(caseData.id)

  const load = useCallback(() => {
    api
      .listPayments(caseData.id)
      .then((result) => {
        setPayments(result)
        setDrafts(toDrafts(result.milestones.length > 0 ? result.milestones : result.suggested))
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  useEffect(load, [load])

  const milestones = payments?.milestones ?? []
  const billingStarted = milestones.some((m) => m.requestedAt !== null)
  const draftTotal = drafts.reduce((sum, d) => sum + (parseMoney(d.amount) ?? 0), 0)
  const nextPending = milestones.find((m) => m.status === 'pending')
  const milestoneTotal = milestones.reduce((sum, m) => sum + m.amount, 0)
  const unbilled = caseData.summary.contractTotal - milestoneTotal
  const refresh = () => {
    load()
    onChanged()
  }

  async function saveMilestones() {
    const inputs: MilestoneInput[] = []
    for (const draft of drafts) {
      const amount = parseMoney(draft.amount)
      if (!draft.name.trim() || amount === null || amount < 0) {
        setError('每個節點都要有名稱與整數金額')
        return
      }
      inputs.push({ name: draft.name.trim(), amount })
    }
    try {
      const result = await api.replacePayments(caseData.id, inputs)
      setPayments(result)
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function requestPayment(milestone: PaymentMilestone) {
    try {
      await api.requestPayment(milestone.id)
      refresh()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  function updateDraft(index: number, patch: Partial<DraftMilestone>) {
    setDrafts(drafts.map((d, i) => (i === index ? { ...d, ...patch } : d)))
  }

  function removeDraft(index: number) {
    setDrafts(drafts.filter((_, i) => i !== index))
  }

  function balanceLastDraft() {
    const last = drafts.length - 1
    const othersTotal = drafts.slice(0, last).reduce((sum, d) => sum + (parseMoney(d.amount) ?? 0), 0)
    updateDraft(last, { amount: String(caseData.summary.contractTotal - othersTotal) })
  }

  const balanceTarget = caseData.summary.contractTotal - drafts.slice(0, -1).reduce((sum, d) => sum + (parseMoney(d.amount) ?? 0), 0)

  return (
    <section className="stack">
      <ErrorText message={error} />
      {milestones.length > 0 && (
        <TapeMeasure total={caseData.summary.contractTotal} filled={caseData.summary.paidTotal} marks={runningTotals(milestones.slice(0, -1).map((m) => m.amount))} />
      )}
      {payments && !billingStarted && (
        <details className="card stack" open={milestones.length === 0}>
          <summary>{milestones.length === 0 ? '設定付款節點' : '調整付款節點'}</summary>
          <p className="hint">預設比例參考內政部定型化契約草案：開工前、完成 1/3、2/3、完工各 20%，驗收 15%，保固金 5%。</p>
          {drafts.map((draft, index) => (
            <div className="milestone-draft" key={index}>
              <input className="input" aria-label={`第 ${index + 1} 期名稱`} value={draft.name} onChange={(e) => updateDraft(index, { name: e.target.value })} />
              <input
                className="input"
                aria-label={`第 ${index + 1} 期金額`}
                inputMode="numeric"
                value={draft.amount}
                onChange={(e) => updateDraft(index, { amount: e.target.value })}
              />
              <button
                type="button"
                className="button button--danger-text button--small"
                aria-label={`刪除第 ${index + 1} 期`}
                disabled={drafts.length <= 1}
                onClick={() => removeDraft(index)}
              >
                刪除
              </button>
            </div>
          ))}
          <p className={draftTotal === caseData.summary.contractTotal ? 'muted' : 'text-warning'}>
            合計 {formatMoney(draftTotal)}／合約 {formatMoney(caseData.summary.contractTotal)}
          </p>
          <div className="button-row">
            <button type="button" className="button button--secondary button--small" onClick={() => setDrafts([...drafts, { name: '', amount: '0' }])}>
              新增一期
            </button>
            <button type="button" className="button button--secondary button--small" onClick={() => payments && setDrafts(toDrafts(payments.suggested))}>
              依合約金額重算
            </button>
            {drafts.length > 0 && draftTotal !== caseData.summary.contractTotal && balanceTarget >= 0 && (
              <button type="button" className="button button--secondary button--small" onClick={balanceLastDraft}>
                差額補到最後一期
              </button>
            )}
          </div>
          <button type="button" className="button button--primary" onClick={saveMilestones}>
            儲存節點
          </button>
        </details>
      )}
      {milestones.length > 0 && (
        <ol className="group timeline">
          {milestones.map((milestone) => (
            <MilestoneRow key={milestone.id} caseData={caseData} milestone={milestone} opened={findOpen('payment', milestone.id)} onChanged={refresh} onError={setError} />
          ))}
        </ol>
      )}
      {milestones.length > 0 && <p className="hint">業主簽認的變更單會自動加到下一期尚未請款的款項；追減從最後幾期扣除。</p>}
      {milestones.length > 0 && unbilled !== 0 && (
        <p className="notice notice--warning" role="status">
          付款節點合計 {formatMoney(milestoneTotal)}，與合約金額差 {formatMoney(unbilled)}，請與業主確認差額怎麼處理。
        </p>
      )}
      {nextPending && (
        <ActionBar>
          <button type="button" className="button button--primary" onClick={() => requestPayment(nextPending)}>
            請款：{nextPending.name} {formatMoney(nextPending.amount)}
          </button>
        </ActionBar>
      )}
    </section>
  )
}

type RowProps = {
  caseData: Case
  milestone: PaymentMilestone
  opened: LinkOpen | undefined
  onChanged: () => void
  onError: (message: string) => void
}

function MilestoneRow({ caseData, milestone, opened, onChanged, onError }: RowProps) {
  const [paying, setPaying] = useState(false)
  const [amount, setAmount] = useState(String(milestone.amount))
  const [paidOn, setPaidOn] = useState(todayInTaipei())

  async function handlePaid() {
    const paidAmount = parseMoney(amount)
    if (paidAmount === null || paidAmount <= 0) {
      onError('收款金額要是正整數')
      return
    }
    try {
      await api.markPaid(milestone.id, paidAmount, paidOn)
      setPaying(false)
      onChanged()
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

  const message = paymentMessage(caseData, milestone)
  const awaiting = milestone.status === 'requested' || milestone.status === 'overdue'

  return (
    <li className={`timeline__step timeline__step--${milestone.status}`}>
      <div className="group__item">
        <div className="row">
          <span className="group__title">{milestone.name}</span>
          <Money amount={milestone.amount} />
        </div>
        <div className="row">
          <StatusBadge status={milestone.status} />
          <span className="muted">
            {milestone.paidAt
              ? `${formatDate(milestone.paidAt)} 收 ${formatMoney(milestone.paidAmount)}`
              : milestone.requestedAt && `${formatDate(milestone.requestedAt)} 請款`}
          </span>
        </div>
        {awaiting && <span className="muted">{openedLabel(opened)}</span>}
        <AdjustmentList adjustments={milestone.adjustments} />
        {milestone.status !== 'paid' && !paying && (
          <button type="button" className="button button--secondary button--small" onClick={() => setPaying(true)}>
            記錄收款
          </button>
        )}
        {paying && (
          <div className="stack">
            <div className="grid-2">
              <input className="input" aria-label="收款金額" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <input className="input" aria-label="收款日期" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
            </div>
            <div className="button-row button-row--split">
              <button type="button" className="button button--secondary" onClick={() => setPaying(false)}>
                取消
              </button>
              <button type="button" className="button button--primary" onClick={handlePaid}>
                確認收款
              </button>
            </div>
          </div>
        )}
        {milestone.shareToken && awaiting && <ShareActions token={milestone.shareToken} message={message} title={milestone.status === 'overdue' ? '提醒付款連結' : '請款通知連結'} />}
      </div>
    </li>
  )
}

export default PaymentsTab

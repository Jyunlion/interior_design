import { useCallback, useEffect, useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, MilestoneInput, PaymentMilestone, Payments } from '../../api/types.ts'
import { formatDate, formatMoney, parseMoney, todayInTaipei } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import ShareActions from '../ShareActions.tsx'
import StatusBadge from '../StatusBadge.tsx'

type Props = { caseData: Case; onChanged: () => void }

type DraftMilestone = { name: string; amount: string }

function toDrafts(inputs: MilestoneInput[]): DraftMilestone[] {
  return inputs.map((input) => ({ name: input.name, amount: String(input.amount) }))
}

function PaymentsTab({ caseData, onChanged }: Props) {
  const [payments, setPayments] = useState<Payments | null>(null)
  const [drafts, setDrafts] = useState<DraftMilestone[]>([])
  const [error, setError] = useState('')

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

  const billingStarted = payments?.milestones.some((m) => m.requestedAt !== null) ?? false
  const draftTotal = drafts.reduce((sum, d) => sum + (parseMoney(d.amount) ?? 0), 0)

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

  function updateDraft(index: number, patch: Partial<DraftMilestone>) {
    setDrafts(drafts.map((d, i) => (i === index ? { ...d, ...patch } : d)))
  }

  return (
    <section className="stack">
      <ErrorText message={error} />
      {!billingStarted && (
        <details className="card" open={payments?.milestones.length === 0}>
          <summary>設定付款節點</summary>
          <p className="hint">預設比例參考內政部定型化契約草案：開工前、完成 1/3、2/3、完工各 20%，驗收 15%，保固金 5%。</p>
          {drafts.map((draft, index) => (
            <div className="grid-2" key={index}>
              <input className="input" aria-label={`第 ${index + 1} 期名稱`} value={draft.name} onChange={(e) => updateDraft(index, { name: e.target.value })} />
              <input
                className="input"
                aria-label={`第 ${index + 1} 期金額`}
                inputMode="numeric"
                value={draft.amount}
                onChange={(e) => updateDraft(index, { amount: e.target.value })}
              />
            </div>
          ))}
          <p className="muted">
            合計 {formatMoney(draftTotal)}／合約 {formatMoney(caseData.summary.contractTotal)}
          </p>
          <div className="button-row">
            <button type="button" className="button button--secondary" onClick={() => setDrafts([...drafts, { name: '', amount: '0' }])}>
              新增一期
            </button>
            <button type="button" className="button button--secondary" onClick={() => payments && setDrafts(toDrafts(payments.suggested))}>
              依合約金額重算
            </button>
            <button type="button" className="button button--primary" onClick={saveMilestones}>
              儲存節點
            </button>
          </div>
        </details>
      )}
      <ul className="list">
        {payments?.milestones.map((milestone) => (
          <MilestoneRow key={milestone.id} caseData={caseData} milestone={milestone} onChanged={() => { load(); onChanged() }} onError={setError} />
        ))}
      </ul>
    </section>
  )
}

type RowProps = {
  caseData: Case
  milestone: PaymentMilestone
  onChanged: () => void
  onError: (message: string) => void
}

function MilestoneRow({ caseData, milestone, onChanged, onError }: RowProps) {
  const [paying, setPaying] = useState(false)
  const [amount, setAmount] = useState(String(milestone.amount))
  const [paidOn, setPaidOn] = useState(todayInTaipei())

  async function handleRequest() {
    try {
      await api.requestPayment(milestone.id)
      onChanged()
    } catch (failure) {
      onError(errorMessage(failure))
    }
  }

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

  const message = `${caseData.clientName || '您好'}，「${caseData.name}」${milestone.name}款 ${formatMoney(milestone.amount)} 請款通知，明細請看連結：`

  return (
    <li className="card stack">
      <div className="row">
        <span>
          <strong>{milestone.name}</strong> <StatusBadge status={milestone.status} />
        </span>
        <Money amount={milestone.amount} />
      </div>
      {milestone.requestedAt && <p className="muted">請款日 {formatDate(milestone.requestedAt)}</p>}
      {milestone.paidAt && (
        <p className="muted">
          {formatDate(milestone.paidAt)} 收款 {formatMoney(milestone.paidAmount)}
        </p>
      )}
      {milestone.status !== 'paid' && (
        <div className="button-row">
          {milestone.status === 'pending' && (
            <button type="button" className="button" onClick={handleRequest}>
              請款
            </button>
          )}
          <button type="button" className="button button--secondary" onClick={() => setPaying(!paying)}>
            記錄收款
          </button>
        </div>
      )}
      {paying && (
        <div className="grid-2">
          <input className="input" aria-label="收款金額" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input className="input" aria-label="收款日期" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          <button type="button" className="button button--primary" onClick={handlePaid}>
            確認收款
          </button>
        </div>
      )}
      {milestone.shareToken && milestone.status !== 'paid' && <ShareActions token={milestone.shareToken} message={message} />}
    </li>
  )
}

export default PaymentsTab

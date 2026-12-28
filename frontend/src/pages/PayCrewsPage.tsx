import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { payoutsApi } from '../api/payouts.ts'
import type { CrewBankAccount, Payout, PayoutBoard, PayoutExpense } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ChoosePayees from '../components/payouts/ChoosePayees.tsx'
import TellStep from '../components/payouts/TellStep.tsx'
import TransferStep from '../components/payouts/TransferStep.tsx'
import { formatMoney } from '../lib/format.ts'
import { stepOf, type PayoutStep } from '../lib/payouts.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/payouts.css'
import { crewsApi } from '../api/crews.ts'
import { ApiError, errorMessage } from '../api/request.ts'

const titles: Record<PayoutStep, string> = { choose: '這次要付誰', transfer: '一位一位轉', tell: '通知師傅' }

function PayCrewsPage() {
  const navigate = useNavigate()
  const loaded = useLoaded('payouts', payoutsApi.board)
  const { value: board, reload, set } = loaded
  const [chosenStep, setChosenStep] = useState<PayoutStep | null>(null)
  const [justPaid, setJustPaid] = useState<Payout | null>(null)
  const [busy, setBusy] = useState(false)
  const working = useRef(false)
  const [error, setError] = useState('')
  const step = board ? stepOf(board, chosenStep) : 'choose'

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [step])

  useEffect(() => {
    const comeBack = () => document.visibilityState === 'visible' && !working.current && reload()
    document.addEventListener('visibilitychange', comeBack)
    return () => document.removeEventListener('visibilitychange', comeBack)
  }, [reload])

  async function change(request: () => Promise<PayoutBoard>, then?: (board: PayoutBoard) => void) {
    if (working.current) {
      return
    }
    working.current = true
    setBusy(true)
    setError('')
    try {
      const next = await request()
      set(next)
      then?.(next)
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 404 ? '名單剛剛在別的地方改過，已經更新，請再看一次' : errorMessage(failure))
      reload()
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  function goTo(next: PayoutStep | null) {
    setChosenStep(next)
    setJustPaid(null)
    setError('')
  }

  const start = (expenses: PayoutExpense[]) => change(() => payoutsApi.start(expenses), () => goTo(null))
  const undo = (payout: Payout) =>
    change(
      () => payoutsApi.undo(payout.id),
      () => goTo(null),
    )

  async function saveAccount(payout: Payout, account: CrewBankAccount) {
    const trades = [...new Set(payout.items.map(({ trade }) => trade).filter(Boolean))].slice(0, 5)
    const contactId = payout.contactId ?? (await crewsApi.createCrewContact({ name: payout.items[0].payee, trades, phone: '', lineId: '', note: '', aliases: [] })).id
    try {
      await payoutsApi.saveAccount(contactId, account)
    } finally {
      set(await payoutsApi.board())
    }
  }

  const notice = (
    <>
      <ErrorText message={error} reveal />
      {justPaid && !error && (
        <div className="notice notice--action payout-just" role="status">
          <span>
            ✓ {justPaid.name} {formatMoney(justPaid.total)} 記好了
          </span>
          <button type="button" className="button button--quiet button--small" aria-label={`復原付款：${justPaid.name}（剛才那筆）`} disabled={busy} onClick={() => void undo(justPaid)}>
            復原
          </button>
        </div>
      )}
    </>
  )

  return (
    <main className="page page--with-bar payouts">
      <PageHeader
        title={titles[step]}
        backTo="/money#payables"
        actions={
          step === 'choose' || !board ? undefined : (
            <button type="button" className="button button--quiet button--small" onClick={() => goTo('choose')}>
              {step === 'tell' ? '再付別人' : '改名單'}
            </button>
          )
        }
      />
      {!board && (loaded.phase === 'failed' ? <LoadRetryNotice text={`要付的錢沒載入。${loaded.error}`} onRetry={reload} /> : <p className="muted">載入中…</p>)}
      {board && step === 'choose' && <ChoosePayees board={board} busy={busy} notice={notice} onStart={(expenses) => void start(expenses)} onCancel={board.payouts.length > 0 ? () => goTo(null) : undefined} />}
      {board && step === 'transfer' && (
        <TransferStep
          board={board}
          busy={busy}
          notice={notice}
          onPay={(payout, input) => change(() => payoutsApi.pay(payout.id, input), () => setJustPaid(payout))}
          onUndo={(payout) => void undo(payout)}
          onRefresh={(payout) => void change(() => payoutsApi.refresh(payout.id))}
          onDrop={(payout) => void change(() => payoutsApi.drop(payout.id), () => setJustPaid(null))}
          onAccount={saveAccount}
          onTell={() => goTo('tell')}
        />
      )}
      {board && step === 'tell' && (
        <TellStep
          board={board}
          busy={busy}
          notice={notice}
          onTold={(payout) => void change(() => payoutsApi.told(payout.id), () => setJustPaid(null))}
          onUndo={(payout) => void undo(payout)}
          onBack={() => goTo(null)}
          onFinish={(noNotice) => void change(() => payoutsApi.finish(board.payouts.flatMap(({ id, paidAt }) => (paidAt ? [id] : [])), noNotice), (next) => (next.payouts.length > 0 ? goTo(null) : navigate('/money#paid')))}
        />
      )}
    </main>
  )
}

export default PayCrewsPage

import { useState, type FormEvent } from 'react'
import type { CrewIssuePayOffer } from '../api/types.ts'
import { offeredPay, payOfferText } from '../lib/crewIssuePay.ts'
import { parseClaimAmount } from '../lib/crewClaims.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import MoneyField from './MoneyField.tsx'
import MoneyReading from './MoneyReading.tsx'

type Props = { offer: CrewIssuePayOffer; trade: string; busy: boolean; onChoose: (amount: number | null) => void }

function CrewPayOffer({ offer, trade, busy, onChoose }: Props) {
  const [text, setText] = useState(String(offeredPay(offer)))
  const { form } = useKeepTyping({ value: text, what: `${trade}的新工錢` })
  const amount = parseClaimAmount(text)
  const unchanged = amount === offer.agreedPay

  function submit(event: FormEvent) {
    event.preventDefault()
    if (amount !== null && !unchanged) {
      onChoose(amount)
    }
  }

  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label={`${trade}的新工錢`}>
      <MoneyField label={`新的議定工錢（${trade}）`} value={text} onChange={setText} />
      <MoneyReading text={text} />
      <p className="muted">{payOfferText(offer)}</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={() => onChoose(null)}>
          先不改工錢
        </button>
        <button type="submit" className="button button--primary" disabled={busy || amount === null || unchanged}>
          改工錢並告訴師傅
        </button>
      </div>
    </form>
  )
}

export default CrewPayOffer

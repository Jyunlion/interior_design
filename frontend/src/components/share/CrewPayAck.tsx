import { api } from '../../api/client.ts'
import type { CrewPayAck as Ack, ShareCrew } from '../../api/types.ts'
import { ackedPayText, payAckDay, payAckState, payTermsText, type PayTerms } from '../../lib/crewPay.ts'
import { formatMoney } from '../../lib/format.ts'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

function crewTerms(crew: ShareCrew): { terms: PayTerms; ack: Ack | null | undefined } | null {
  if (crew.labor) {
    return { terms: { amount: crew.labor.dayRate, perDay: true }, ack: crew.labor.ack }
  }
  return crew.pay ? { terms: { amount: crew.pay.agreed, perDay: false }, ack: crew.pay.ack } : null
}

function CrewPayAck({ token, crew, onUpdated }: UpdateProps & { crew: ShareCrew }) {
  const current = crewTerms(crew)
  if (!current) {
    return null
  }
  const { terms, ack } = current
  const state = payAckState(terms, ack)
  return (
    <section className="stack crew-pay-ack" aria-label={terms.perDay ? '點工單價' : '議定工錢'}>
      <p className="crew-pay-ack__amount">
        {terms.perDay ? '點工 每工' : '議定工錢'} <strong>{formatMoney(terms.amount)}</strong>
      </p>
      {state.kind === 'agreed' ? (
        <p className="notice notice--done">
          ✓ {state.ack.by} {payAckDay(state.ack)} 已同意這個工錢
        </p>
      ) : (
        <>
          {state.kind === 'changed' && (
            <p className="notice notice--warning" role="status">
              工錢已改為 {payTermsText(terms)}，請再確認（之前同意的是 {ackedPayText(state.ack)}）
            </p>
          )}
          <ConfirmForm
            label="工錢我同意"
            initialName={ack?.by || crew.confirmedBy || crew.crewName}
            hint="工錢沒問題就按同意，設計師會收到通知；有問題請直接 LINE 設計師。"
            onConfirm={(name) => api.acknowledgeCrewPay(token, { name, amount: terms.amount, perDay: terms.perDay })}
            onUpdated={onUpdated}
          />
        </>
      )}
    </section>
  )
}

export default CrewPayAck

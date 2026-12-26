import type { ShareCrew } from '../../api/types.ts'
import { ackedPayText, crewPayTerms, payAckDay, payAckState, payTermsText } from '../../lib/crewPay.ts'
import { unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'
import { crewShareApi } from '../../api/crewShare.ts'

function CrewPayAck({ token, crew, main = true, onUpdated }: UpdateProps & { crew: ShareCrew; main?: boolean }) {
  const current = crewPayTerms(crew)
  if (!current) {
    return null
  }
  const { terms, ack } = current
  const state = payAckState(terms, ack)
  return (
    <section id="crew-pay-ack" className="stack crew-pay-ack" aria-label={terms.perDay ? '點工單價' : '議定工錢'}>
      <p className="crew-pay-ack__amount">
        {terms.perDay ? '點工 每工' : '議定工錢'} <strong>{unbrokenMoney(terms.amount)}</strong>
      </p>
      {state.kind === 'agreed' ? (
        <p className="crew-pay-ack__agreed">
          ✓ {state.ack.by} {payAckDay(state.ack)} 已同意這個工錢
        </p>
      ) : (
        <>
          {state.kind === 'changed' && (
            <p className="notice notice--warning" role="status">
              工錢已改為 {wholeAmounts(payTermsText(terms))}，請再確認（之前同意的是 {wholeAmounts(ackedPayText(state.ack))}）
            </p>
          )}
          <ConfirmForm
            label="工錢我同意"
            compactName
            second={!main}
            hint="工錢沒問題就按同意，設計師會收到通知；有問題請直接 LINE 設計師。"
            onConfirm={(name) => crewShareApi.acknowledgeCrewPay(token, { name, amount: terms.amount, perDay: terms.perDay })}
            onUpdated={onUpdated}
          />
        </>
      )}
    </section>
  )
}

export default CrewPayAck

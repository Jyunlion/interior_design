import { api } from '../../api/client.ts'
import type { ShareCrew } from '../../api/types.ts'
import { payAckDay, payAckState } from '../../lib/crewPay.ts'
import { formatMoney } from '../../lib/format.ts'
import ConfirmForm from './ConfirmForm.tsx'
import type { UpdateProps } from './updateProps.ts'

function CrewPayAck({ token, crew, onUpdated }: UpdateProps & { crew: ShareCrew }) {
  const pay = crew.pay
  if (!pay) {
    return null
  }
  const state = payAckState(pay.agreed, pay.ack)
  return (
    <section className="stack crew-pay-ack" aria-label="議定工錢">
      <p className="crew-pay-ack__amount">
        議定工錢 <strong>{formatMoney(pay.agreed)}</strong>
      </p>
      {state.kind === 'agreed' ? (
        <p className="notice notice--done">
          ✓ {state.ack.by} {payAckDay(state.ack)} 已同意這個工錢
        </p>
      ) : (
        <>
          {state.kind === 'changed' && (
            <p className="notice notice--warning" role="status">
              工錢已改為 {formatMoney(pay.agreed)}，請再確認（之前同意的是 {formatMoney(state.ack.amount)}）
            </p>
          )}
          <ConfirmForm
            label="工錢我同意"
            initialName={pay.ack?.by || crew.confirmedBy || crew.crewName}
            hint="工錢沒問題就按同意，設計師會收到通知；有問題請直接 LINE 設計師。"
            onConfirm={(name) => api.acknowledgeCrewPay(token, { name, amount: pay.agreed })}
            onUpdated={onUpdated}
          />
        </>
      )}
    </section>
  )
}

export default CrewPayAck

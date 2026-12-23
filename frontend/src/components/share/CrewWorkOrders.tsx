import { useState, type FormEvent } from 'react'
import { errorMessage, workOrdersApi } from '../../api/client.ts'
import type { ShareCrew, ShareWorkOrder } from '../../api/types.ts'
import { formatShortDateTime, unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import { crewOrderWaiting, materialsText, workOrderChanges, workOrderTitle } from '../../lib/workOrders.ts'
import ErrorText from '../ErrorText.tsx'
import WorkOrderContent from '../WorkOrderContent.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import ShareFold from './ShareFold.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'

type OrderProps = UpdateProps & { crew: ShareCrew; order: ShareWorkOrder; main: boolean }

function ObjectionForm({ token, order, onUpdated, onCancel }: UpdateProps & { order: ShareWorkOrder; onCancel: () => void }) {
  const field = useSignerField()
  const reloadWhenChanged = useReloadWhenChanged()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function send(event: FormEvent) {
    event.preventDefault()
    if (!reason.trim() || !field.name.trim()) {
      setError(reason.trim() ? missingNameError(field) : '請寫哪裡不對')
      return
    }
    setBusy(true)
    try {
      const view = await workOrdersApi.object(token, order.id, { name: field.name.trim(), reason: reason.trim() })
      field.remember(field.name)
      onUpdated(view)
      onCancel()
    } catch (failure) {
      setError((await reloadWhenChanged(failure)) ? '' : errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card stack" onSubmit={send} aria-label="跟設計師說哪裡不對">
      <label className="field">
        <span>哪裡不對？</span>
        <textarea className="input" rows={3} maxLength={300} autoFocus value={reason} placeholder="例：拆除清運沒有算進去" onChange={(event) => setReason(event.target.value)} />
      </label>
      <SignerNameField field={field} />
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          送給設計師
        </button>
      </div>
    </form>
  )
}

function WaitingOrder({ token, crew, order, main, onUpdated }: OrderProps) {
  const [objecting, setObjecting] = useState(false)
  const changes = order.before ? workOrderChanges(order.before, order) : []
  const title = workOrderTitle(order)
  return (
    <section className="card stack crew-work-order" aria-label={title}>
      <h2 className="crew-work-order__title">
        <span>{title}</span>
        <strong>
          {unbrokenMoney(order.total)} <span className="crew-work-order__materials">{materialsText(order.withMaterials)}</span>
        </strong>
      </h2>
      {order.before && (
        <div className="notice notice--warning" role="status">
          <p>設計師改過，請再確認。改了：</p>
          <ul className="crew-work-order__changes">
            {changes.map((change) => (
              <li key={change}>{wholeAmounts(change)}</li>
            ))}
          </ul>
        </div>
      )}
      <WorkOrderContent order={order} visit={crew} />
      {order.objectedAt && (
        <div className="notice" role="status">
          <p>
            {order.objectedBy} {formatShortDateTime(order.objectedAt)} 跟設計師說：
          </p>
          <p className="pre-wrap">「{order.objection}」</p>
          <p>等設計師改好，這裡會換成新的內容。</p>
        </div>
      )}
      {objecting ? (
        <ObjectionForm token={token} order={order} onUpdated={onUpdated} onCancel={() => setObjecting(false)} />
      ) : (
        <>
          <ConfirmForm
            label={order.objectedAt ? '照這份就好，我確認' : '發包單我確認'}
            compactName
            second={!main || order.objectedAt !== null}
            hint="確認後，內容和工錢就照這份。"
            onConfirm={(name) => workOrdersApi.confirm(token, order.id, name)}
            onUpdated={onUpdated}
          />
          <button type="button" className="button button--quiet no-print" onClick={() => setObjecting(true)}>
            {order.objectedAt ? '再補充哪裡不對' : '內容不對，跟設計師說'}
          </button>
        </>
      )}
    </section>
  )
}

function AgreedOrder({ crew, order }: { crew: ShareCrew; order: ShareWorkOrder }) {
  const title = workOrderTitle(order)
  return (
    <ShareFold id={`work-order-${order.id}`} title={`${title} ${unbrokenMoney(order.total)}`} meta={order.confirmedAt ? `✓ ${order.confirmedBy} ${formatShortDateTime(order.confirmedAt).split(' ')[0]} 已確認` : undefined}>
      <WorkOrderContent order={order} visit={crew} />
    </ShareFold>
  )
}

function CrewWorkOrders({ token, crew, main = true, onUpdated }: UpdateProps & { crew: ShareCrew; main?: boolean }) {
  const orders = crew.workOrders ?? []
  const firstWaiting = orders.find((order) => !order.confirmedAt)
  return (
    <section id="crew-pay-ack" className="stack" aria-label="發包單與工錢">
      {orders.filter((order) => !order.confirmedAt).map((order) => (
        <WaitingOrder key={order.id} token={token} crew={crew} order={order} main={main && order === firstWaiting && crewOrderWaiting(orders)} onUpdated={onUpdated} />
      ))}
      {orders.filter((order) => order.confirmedAt).map((order) => (
        <AgreedOrder key={order.id} crew={crew} order={order} />
      ))}
    </section>
  )
}

export default CrewWorkOrders

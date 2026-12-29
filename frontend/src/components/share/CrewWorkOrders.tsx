import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { CrewWorkItem, ShareCrew, ShareWorkOrder } from '../../api/types.ts'
import { extraPayText } from '../../lib/crewWork.ts'
import { formatShortDateTime, unbrokenMoney, wholeAmounts } from '../../lib/format.ts'
import { revealMessage } from '../../lib/reveal.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import { ListChanges } from '../ClientListStatus.tsx'
import ErrorText from '../ErrorText.tsx'
import WorkOrderContent from '../WorkOrderContent.tsx'
import ConfirmForm from './ConfirmForm.tsx'
import CrewIcon from './CrewIcon.tsx'
import ShareFold from './ShareFold.tsx'
import SignerNameField from './SignerNameField.tsx'
import type { UpdateProps } from './updateProps.ts'
import '../../styles/needs.css'
import { crewShareApi } from '../../api/crewShare.ts'
import { errorMessage } from '../../api/request.ts'
import { lineTitle, quantityText, crewOrderWaiting, workOrderTitle, materialsText, workOrderChanges } from '../../lib/workOrderText.ts'

type OrderProps = UpdateProps & { crew: ShareCrew; order: ShareWorkOrder; main: boolean; justAnswered: boolean; onAnswered: () => void }

function ObjectionForm({ token, order, onUpdated, onAnswered, onCancel }: Pick<OrderProps, 'token' | 'order' | 'onUpdated' | 'onAnswered'> & { onCancel: () => void }) {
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
      const view = await crewShareApi.objectToWorkOrder(token, order.id, { name: field.name.trim(), reason: reason.trim() })
      field.remember(field.name)
      onAnswered()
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

function OutsideWork({ items }: { items: CrewWorkItem[] }) {
  const outside = items.filter(({ extraPay }) => extraPay)
  return (
    outside.length > 0 && (
      <div className="notice notice--warning crew-work-order__outside">
        <p>
          <strong>不在這張發包單</strong>
        </p>
        <ul aria-label="不在這張發包單">
          {outside.map((item) => (
            <li key={item.key}>
              {item.quantityMilli < 0 && '減作 '}
              {lineTitle({ name: item.name, space: item.space ?? '' })} {quantityText(Math.abs(item.quantityMilli), item.unit)}：{item.extraPay && extraPayText(item.extraPay)}
            </li>
          ))}
        </ul>
      </div>
    )
  )
}

function OrderAnswer({ order }: { order: ShareWorkOrder }) {
  const { asked, before } = order
  const compared = asked?.before ?? before
  if (!compared) {
    return null
  }
  const changes = workOrderChanges(compared, order).map(wholeAmounts)
  return (
    <section className="notice notice--warning need-notice" aria-label="設計師的修改">
      {asked && changes.length === 0 && <p>設計師看過了，內容沒有改。還有疑問，請直接 LINE 問設計師。</p>}
      {asked && changes.length > 0 && (
        <p>
          <strong>已照您說的修改，請再確認</strong>
        </p>
      )}
      {asked && <p className="pre-wrap">您說：「{asked.objection}」</p>}
      {changes.length > 0 && <p>{asked ? '改了：' : '設計師改過，請再確認。改了：'}</p>}
      <ListChanges changes={changes} />
      {asked && before && <p>您之前確認的合計是 {unbrokenMoney(before.total)}，確認這份之前照舊。</p>}
    </section>
  )
}

function ConfirmedResult({ order }: { order: ShareWorkOrder }) {
  return (
    <div className="crew-result" role="status">
      <strong>✓ 已確認，設計師會看到</strong>
      <span>
        {workOrderTitle(order)} {unbrokenMoney(order.total)}，內容和工錢就照這份。
      </span>
    </div>
  )
}

function OpenOrder({ token, crew, order, main, justAnswered, onAnswered, onUpdated }: OrderProps) {
  const [objecting, setObjecting] = useState(false)
  const card = useRef<HTMLElement>(null)
  const title = workOrderTitle(order)
  const answeredAt = justAnswered ? (order.confirmedAt ?? order.objectedAt) : null

  useEffect(() => {
    if (answeredAt) {
      revealMessage(card.current?.querySelector<HTMLElement>('[role="status"]'))
    }
  }, [answeredAt])

  return (
    <section ref={card} className="card stack crew-work-order" aria-label={title}>
      <h2 className="crew-work-order__title">
        <span>{title}</span>
        <strong>
          {unbrokenMoney(order.total)} <span className="crew-work-order__materials">{materialsText(order.withMaterials)}</span>
        </strong>
      </h2>
      <OrderAnswer order={order} />
      <WorkOrderContent order={order} visit={crew} />
      {!order.extra && <OutsideWork items={crew.work.items} />}
      {order.objectedAt && !order.confirmedAt && (
        <div className={justAnswered ? 'crew-result' : 'notice'} role="status">
          {justAnswered && <strong>✓ 已告訴設計師</strong>}
          <p>
            {order.objectedBy} {formatShortDateTime(order.objectedAt)} 跟設計師說：
          </p>
          <p className="pre-wrap">「{order.objection}」</p>
          <p>等設計師改好，這裡會換成新的內容。</p>
        </div>
      )}
      {order.confirmedAt ? (
        <ConfirmedResult order={order} />
      ) : objecting ? (
        <ObjectionForm token={token} order={order} onAnswered={onAnswered} onUpdated={onUpdated} onCancel={() => setObjecting(false)} />
      ) : (
        <>
          <ConfirmForm
            label={order.objectedAt ? '照這份就好，我確認' : '發包單我確認'}
            compactName
            second={!main || order.objectedAt !== null}
            hint="確認後，內容和工錢就照這份。"
            onConfirm={(name) => crewShareApi.confirmWorkOrder(token, order.id, name)}
            onUpdated={(view) => {
              onAnswered()
              onUpdated(view)
            }}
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
    <ShareFold icon={<CrewIcon shape="order" />} id={`work-order-${order.id}`} title={`${title} ${unbrokenMoney(order.total)}`} meta={order.confirmedAt ? `✓ ${order.confirmedBy} ${formatShortDateTime(order.confirmedAt).split(' ')[0]} 已確認` : undefined}>
      <WorkOrderContent order={order} visit={crew} />
      {!order.extra && <OutsideWork items={crew.work.items} />}
    </ShareFold>
  )
}

type Props = UpdateProps & { crew: ShareCrew; main?: boolean; answered: number[]; onAnswered: (orderId: number) => void }

function CrewWorkOrders({ token, crew, main = true, answered, onAnswered, onUpdated }: Props) {
  const orders = crew.workOrders ?? []
  const firstWaiting = orders.find((order) => !order.confirmedAt)
  const open = orders.filter((order) => !order.confirmedAt || answered.includes(order.id))
  return (
    <section id="crew-pay-ack" className="stack" aria-label="發包單與工錢">
      {open.map((order) => (
        <OpenOrder
          key={order.id}
          token={token}
          crew={crew}
          order={order}
          main={main && order === firstWaiting && crewOrderWaiting(orders)}
          justAnswered={answered.includes(order.id)}
          onAnswered={() => onAnswered(order.id)}
          onUpdated={onUpdated}
        />
      ))}
      {orders.filter((order) => !open.includes(order)).map((order) => (
        <AgreedOrder key={order.id} crew={crew} order={order} />
      ))}
    </section>
  )
}

export default CrewWorkOrders

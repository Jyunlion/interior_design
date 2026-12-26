import { useState, type ReactNode } from 'react'
import type { Case, Selection } from '../../api/types.ts'
import { clientItemsAnchor } from '../../lib/clientItems.ts'
import { siteMaterialsApi } from '../../api/siteMaterials.ts'
import { remindedOnText, selectionsReminderMessage } from '../../lib/clientReminders.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { itemSizesAnchor } from '../../lib/itemSizes.ts'
import { materialOrdersAnchor, vendorDeliveryMessage } from '../../lib/materialOrders.ts'
import { earliestOrderDay, orderSelectionNote } from '../../lib/selectionOrders.ts'
import { reminderText, waitingText, type MissingTrade, type SelectionReminder } from '../../lib/selectionReminders.ts'
import { selectionTitle } from '../../lib/selections.ts'
import { shareUrl } from '../../lib/share.ts'
import MaterialOrderAlert from '../MaterialOrderAlert.tsx'
import VendorAskedNote from '../VendorAskedNote.tsx'
import LineShareLink from '../LineShareLink.tsx'
import SelectionPriceDraft from '../case/SelectionPriceDraft.tsx'
import SelectionsToRedo from '../case/SelectionsToRedo.tsx'
import type { Run } from './SelectionTradeEditor.tsx'
import '../../styles/reminders.css'

type Props = {
  caseData: Case
  selections: Selection[]
  reminders: SelectionReminder[]
  run: Run
  unsignedQuote: boolean
  signed: boolean
  opened: boolean
  onAddOption: (selection: Selection) => void
  onOpen: (selection: Selection) => void
  onSetTrade: (missing: MissingTrade) => void
  onOrder: () => void
  onAsk: () => void
  onReminded: () => void
  onJump: (anchor: string) => void
}

function Head({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="row">
      <div>{children}</div>
      {action}
    </div>
  )
}

function ReminderRow({ reminder, caseData, selections, run, unsignedQuote, signed, onAddOption, onOpen, onSetTrade, onOrder, onAsk, onReminded, onJump }: Omit<Props, 'reminders' | 'opened'> & { reminder: SelectionReminder }) {
  const today = todayInTaipei()
  const title = <strong>{reminderText(reminder)}</strong>
  const button = (label: string, onClick: () => void, name?: string) => (
    <button type="button" className="button button--secondary button--small" aria-label={name} onClick={onClick}>
      {label}
    </button>
  )
  const jump = (label: string, anchor: string) => button(label, () => onJump(anchor))

  switch (reminder.kind) {
    case 'late':
      return (
        <>
          <Head action={jump('看下訂', materialOrdersAnchor)}>{title}</Head>
          <ul className="selection-list">
            {reminder.orders.map((order) => (
              <li key={order.id} className="row">
                <span>
                  {order.item}
                  <MaterialOrderAlert order={order} today={today} className="reminders__late" />
                  <VendorAskedNote order={order} today={today} />
                </span>
                <LineShareLink className="button button--secondary button--small" label={`LINE 問廠商：${order.item}`} message={vendorDeliveryMessage(caseData, order)} onShared={() => void run(() => siteMaterialsApi.setAsked([{ id: order.id, askedOn: today }]))}>
                  LINE 問廠商
                </LineShareLink>
              </li>
            ))}
          </ul>
        </>
      )
    case 'changed':
      return (
        <>
          <Head action={jump('看下訂', materialOrdersAnchor)}>{title}</Head>
          <ul className="selection-list">
            {reminder.orders.map((order) => (
              <li key={order.id}>
                {order.item}：{orderSelectionNote(order)}
              </li>
            ))}
          </ul>
        </>
      )
    case 'order': {
      const [first] = reminder.toOrder
      return (
        <Head action={button('去下訂', onOrder)}>
          {title}
          {first.orderBy && <p className={reminder.urgent ? 'text-danger' : 'muted'}>{earliestOrderDay(first.orderBy, today)}</p>}
        </Head>
      )
    }
    case 'waiting': {
      const { todo } = reminder
      return (
        <section aria-label="選材確認提醒">
          <Head
            action={
              reminder.due && (
                <LineShareLink
                  className="button button--secondary button--small"
                  label="LINE 提醒業主選材"
                  message={selectionsReminderMessage(caseData, todo.count ?? reminder.count, shareUrl(todo.token ?? ''), todo.decisions)}
                  onShared={onReminded}
                >
                  LINE 提醒
                </LineShareLink>
              )
            }
          >
            {title}
            <p className={reminder.due ? 'text-warning' : 'muted'}>{waitingText(reminder, today)}</p>
            {todo.lastRemindedAt && <p className="muted">{remindedOnText(todo.lastRemindedAt, todo.remindCount)}</p>}
          </Head>
          <button type="button" className="button button--quiet button--small reminders__again" onClick={onAsk}>
            再傳一次連結
          </button>
        </section>
      )
    }
    case 'ask':
      return <Head action={button('傳連結', onAsk)}>{title}</Head>
    case 'redo':
      return <SelectionsToRedo selections={selections} onAddOption={onAddOption} />
    case 'price':
      return <SelectionPriceDraft caseId={caseData.id} selections={selections} taxRate={caseData.summary?.taxRate ?? 0} unsignedQuote={unsignedQuote} signed={signed} onOpen={onOpen} run={run} />
    case 'trade':
      return (
        <>
          <Head>
            {title}
            <p className="muted">{[...new Set(reminder.missing.map(({ trade }) => trade))].join('、')}師傅的連結看不到</p>
          </Head>
          <ul className="selection-list">
            {reminder.missing.map((missing) => (
              <li key={missing.selection.id} className="row">
                <span>
                  {selectionTitle(missing.selection)} <span className="muted">{missing.selection.spec}</span>
                </span>
                {button(`設為${missing.trade}`, () => onSetTrade(missing), `設為${missing.trade}：${selectionTitle(missing.selection)}（${missing.selection.spec}）`)}
              </li>
            ))}
          </ul>
        </>
      )
    case 'items':
      return <Head action={jump('看自備品', clientItemsAnchor)}>{title}</Head>
    case 'sizes':
      return <Head action={jump('看尺寸', itemSizesAnchor)}>{title}</Head>
  }
}

function SelectionReminders({ reminders, opened, ...shared }: Props) {
  const [open, setOpen] = useState(opened)
  if (reminders.length === 0) {
    return null
  }
  return (
    <section className="reminders" aria-label="要處理的選材">
      <button type="button" className="reminders__line" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="reminders__texts">
          {reminders.map((reminder) => (
            <span key={reminder.kind} className={reminder.kind === 'late' ? 'text-danger' : undefined}>
              {reminderText(reminder)}
            </span>
          ))}
        </span>
        <span className="reminders__more">
          {open ? '收起' : `共 ${reminders.length} 件`}
          <span aria-hidden="true">{open ? ' ▴' : ' ▾'}</span>
        </span>
      </button>
      {open && (
        <ul className="reminders__list">
          {reminders.map((reminder) => (
            <li key={reminder.kind}>
              <ReminderRow reminder={reminder} {...shared} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default SelectionReminders

import MoneyField from '../MoneyField.tsx'
import { useId, useRef, useState } from 'react'
import type { Crew, CrewAssignment, CrewAssignmentInput, CrewDates, CrewContact, CrewPhotoItem, CrewExtraAsk, CrewWorkOrder, PhotoList, WorkCalendar, WorkStandardList } from '../../api/types.ts'
import {
  conflictNotice,
  contactPatch,
  contactForPayee,
  contactsByTrade,
  crewAutofill,
  crewOptions,
  knownTrades,
} from '../../lib/crews.ts'
import { endWithSameLength, runsInto } from '../../lib/crewShift.ts'
import { parseMoney, todayInTaipei, unbrokenMoney } from '../../lib/format.ts'
import { crewOptionText } from '../../lib/crewRecord.ts'
import { crewRename } from '../../lib/crewReplacement.ts'
import { maxClaimAmount } from '../../lib/crewClaims.ts'
import { maxDayRate } from '../../lib/crewLabor.ts'
import { linesForTrade } from '../../lib/tradeLists.ts'
import { maxStandards } from '../../lib/workStandards.ts'
import { crewCalendar, nextWorkingDay, rangeOffDaysText, shiftedEntryText, workingDaysHint } from '../../lib/workCalendar.ts'
import { siteOverlapText } from '../../lib/siteOverlap.ts'
import { sameTrade } from '../../lib/tradeKey.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import ExtrasInPay from '../ExtrasInPay.tsx'
import { extrasToSave, extrasUndecided, payWithExtras, type ExtraChoices } from '../../lib/crewExtras.ts'
import CrewGlance from '../crews/CrewGlance.tsx'
import PhotoListField from '../case/PhotoListField.tsx'
import StandardsField from '../case/StandardsField.tsx'
import { useTradeChoice } from '../case/tradeChoice.ts'
import { usePhotoChoice } from '../case/photoChoice.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import type { Needed } from '../../lib/useLoaded.ts'
import { allLoaded, useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import { useGuardedClose, useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useAgreedPay } from '../../lib/useAgreedPay.ts'
import { useBookingConflicts } from '../../lib/useBookingConflicts.ts'
import LookupNote from '../LookupNote.tsx'
import { formatDay } from '../../lib/dateText.ts'

function emptyInput(calendar?: WorkCalendar): CrewAssignmentInput {
  return { trade: '', crewName: '', crewPhone: '', startsOn: nextWorkingDay(calendar, todayInTaipei()), endsOn: '', note: '', agreedPay: null, dayRate: null, sundayWork: false }
}

export type AssignmentFormProps = {
  caseId?: number
  calendar?: WorkCalendar
  crews: Crew[]
  contacts: CrewContact[]
  photoLists: PhotoList[]
  workStandards: WorkStandardList[]
  listedElsewhere: string[]
  siteVisits: CrewAssignment[]
  needs: Needed[]
  editingId?: number
  initial?: CrewAssignmentInput & { photoItems?: CrewPhotoItem[]; workOrders?: CrewWorkOrder[]; extraAsks?: CrewExtraAsk[] }
  startWith?: Partial<Pick<CrewAssignmentInput, 'trade' | 'crewName' | 'crewPhone' | 'startsOn' | 'endsOn'>>
  submitLabel: string
  onSubmit: (input: CrewAssignmentInput) => Promise<boolean>
  offersShift?: (input: CrewAssignmentInput) => boolean
  onShift?: (input: CrewAssignmentInput, opener: HTMLElement) => void
  onCancel?: () => void
  onClose?: () => void
  closeLabel?: string
  startsAtPay?: boolean
}

function AssignmentForm({ startsAtPay, caseId, calendar, crews, contacts, photoLists, workStandards, listedElsewhere, siteVisits, needs, editingId, initial, startWith, submitLabel, onSubmit, offersShift, onShift, onCancel, onClose, closeLabel = '取消' }: AssignmentFormProps) {
  const listId = useId()
  const [input, setInput] = useState<CrewAssignmentInput>(() => initial ?? { ...emptyInput(calendar), ...startWith })
  const initialAmount = initial?.dayRate ?? initial?.agreedPay
  const [opened, setOpened] = useState(input)
  const [planned, setPlanned] = useState<CrewDates>(input)
  const [glance, setGlance] = useState({ text: '', about: input })
  const [payDecided, setPayDecided] = useState(false)
  const [sameCrew, setSameCrew] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<CrewAssignmentInput>) => setInput((current) => ({ ...current, ...patch }))
  const previousCrew = initial?.crewName ?? ''
  const renameTo = (name: string) => crewRename(contacts, previousCrew, name)
  const phoneOf = (name: string) => (renameTo(name) === 'unknown' && !sameCrew && input.crewPhone === initial?.crewPhone ? '' : input.crewPhone)
  const rename = renameTo(input.crewName)
  const replaced = rename === 'unknown' && !sameCrew
  const crewPhone = phoneOf(input.crewName)
  const orderDecidesPay = Boolean(initial?.workOrders?.length) && !replaced
  const payLeftBehind = replaced && !payDecided && initialAmount ? initialAmount : null
  const bookings = useBookingConflicts(input, calendar, editingId)
  const crewDays = crewCalendar(calendar, input.sundayWork)
  const offWarning = rangeOffDaysText(crewDays, input.startsOn, input.endsOn)
  const workDays = workingDaysHint(crewDays, input.startsOn, input.endsOn)
  const alongside = siteOverlapText(siteVisits, { ...input, id: editingId }, calendar)
  const inTheWay = initial && editingId !== undefined && offersShift?.(input) ? runsInto(siteVisits, { id: editingId, startsOn: initial.startsOn, endsOn: initial.endsOn }, input).map((visit) => `${visit.trade} ${formatDay(visit.startsOn)}`).join('、') : ''
  const trade = input.trade
  const agreed = useAgreedPay({
    caseId: editingId === undefined ? caseId : undefined,
    crewName: input.crewName,
    trade,
    saved: { text: initialAmount ? String(initialAmount) : '', byDay: Boolean(initial?.dayRate) },
  })
  const byDay = agreed.byDay
  const photos = usePhotoChoice({ lists: photoLists, listedElsewhere, trade, saved: initial && { trade: initial.trade, items: initial.photoItems ?? [] } })
  const standards = useTradeChoice({ trade, suggested: linesForTrade(workStandards, trade, maxStandards), saved: initial && { trade: initial.trade, lines: initial.standards ?? [] } })
  const pay = payLeftBehind === null ? agreed.text : ''
  const setPay = (text: string) => {
    setPayDecided(true)
    agreed.type(text)
  }
  const amount = payAmountOf(pay, byDay ? maxDayRate : maxClaimAmount)
  const [choices, setChoices] = useState<ExtraChoices>({})
  const [extrasMissed, setExtrasMissed] = useState(false)
  const asks = byDay || orderDecidesPay || replaced || !amount || amount === initial?.agreedPay ? [] : (initial?.extraAsks ?? [])
  const undecided = extrasUndecided(asks, choices)

  const checks = [bookings, agreed.lookup]
  const uncheckedAtSubmit = useRef({ bookings: false, pay: false })
  const submission = useWhenLoaded([...needs, ...checks], () => {
    const late = uncheckedAtSubmit.current
    const news = [late.bookings && bookings.conflicts.length > 0 && '撞期', late.pay && agreed.prefilled && '上次的工錢'].filter(Boolean).join('、')
    uncheckedAtSubmit.current = { bookings: false, pay: false }
    setGlance({ text: news && `剛查到${news}，看一下，沒問題再按一次「${submitLabel}」`, about: input })
    if (!news) {
      void store()
    }
  })
  const handling = busy || submission.waiting

  async function storeOnceChecked(): Promise<boolean> {
    if (amount === undefined || handling || !input.trade.trim() || !input.startsOn) {
      return false
    }
    if (allLoaded([...needs, ...checks])) {
      return store()
    }
    uncheckedAtSubmit.current = { bookings: bookings.phase !== 'ready', pay: agreed.lookup.phase !== 'ready' }
    submission.start()
    return false
  }

  const { form, submit } = useKeepTyping({
    value: [input, agreed.typed, byDay, sameCrew, photos.typed, standards.typed, choices],
    saved: [opened, initialAmount ? String(initialAmount) : null, Boolean(initial?.dayRate), false, null, null, {}],
    what: `${input.trade.trim() || '新'}的排程`,
    save: storeOnceChecked,
  })

  const close = useGuardedClose(form, () => onClose?.())

  const toSave = (pay: number | null): CrewAssignmentInput => ({ ...input, crewPhone, sameCrew: rename !== 'none' && !replaced ? true : undefined, agreedPay: byDay ? null : pay && payWithExtras(pay, asks, choices), dayRate: byDay ? pay : null, photoList: photos.toSave, standards: standards.toSave, ...(asks.length > 0 && { extras: extrasToSave(asks, choices) }) })

  async function store(): Promise<boolean> {
    if (amount === undefined) {
      return false
    }
    if (undecided) {
      setExtrasMissed(true)
      return false
    }
    setGlance({ text: '', about: input })
    setBusy(true)
    const saved = await onSubmit(toSave(amount))
    setBusy(false)
    if (saved && !onCancel) {
      const next = { ...emptyInput(), startsOn: input.startsOn }
      setInput(next)
      setOpened(next)
      agreed.reset()
      photos.reset()
      standards.reset()
    }
    return saved
  }

  function pickContact(value: string) {
    const [id, trade] = value.split('|')
    const contact = contacts.find((entry) => String(entry.id) === id)
    if (contact) {
      set(contactPatch(input, contact, trade ?? ''))
    }
  }

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      {contacts.length > 0 && (
        <label className="field">
          <span>從師傅通訊錄選</span>
          <select className="input" value={pickedContact(contacts, input)} onChange={(e) => pickContact(e.target.value)}>
            <option value="">選擇師傅，自動填入工種與電話</option>
            {contactsByTrade(contacts).map((group) => (
              <optgroup key={group.trade} label={group.trade}>
                {group.contacts.map((contact) => (
                  <option key={`${group.trade}-${contact.id}`} value={`${contact.id}|${group.trade}`}>
                    {crewOptionText(contact)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      )}
      <div className="grid-2">
        <label className="field">
          <span>工種</span>
          <input
            className="input"
            placeholder="例：水電"
            list={`${listId}-trades`}
            value={input.trade}
            onChange={(e) => set({ trade: e.target.value })}
          />
          <datalist id={`${listId}-trades`}>
            {knownTrades(crews).map((trade) => (
              <option key={trade} value={trade} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>師傅</span>
          <input
            className="input"
            placeholder="例：阿明"
            list={`${listId}-crews`}
            value={input.crewName}
            onChange={(e) => set(crewAutofill(crews, { ...input, crewPhone: phoneOf(e.target.value) }, e.target.value))}
          />
          <datalist id={`${listId}-crews`}>
            {crewOptions(crews, input.trade).map((crew) => (
              <option key={`${crew.name}-${crew.trade}`} value={crew.name} label={[crew.trade, crew.phone].filter(Boolean).join('・')} />
            ))}
          </datalist>
        </label>
      </div>
      <CrewGlance track={contactForPayee(contacts, input.crewName)?.track} />
      {rename === 'unknown' && (
        <div className={replaced ? 'notice notice--warning stack' : 'stack'} role="group" aria-label="換師傅">
          {replaced && (
            <p>
              換掉{previousCrew}：他手上的連結會停用，確認過的日期與工錢也重新開始{initial?.workOrders?.length ? '，發包單會刪掉' : ''}。存好後再把新的連結傳給{input.crewName.trim() || '新的師傅'}。
            </p>
          )}
          <label className="checkbox">
            <input type="checkbox" checked={sameCrew} onChange={(e) => setSameCrew(e.target.checked)} />
            同一個人，只是改名字
          </label>
        </div>
      )}
      <div className="grid-2">
        <label className="field">
          <span>進場日</span>
          <input className="input" type="date" value={input.startsOn} onChange={(e) => set({ startsOn: e.target.value, ...(initial && { endsOn: endWithSameLength(crewDays, planned, e.target.value) }) })} />
        </label>
        <label className="field">
          <span>完成日（選填）</span>
          <input className="input" type="date" min={input.startsOn} value={input.endsOn} onChange={(e) => {
            set({ endsOn: e.target.value })
            setPlanned({ startsOn: input.startsOn, endsOn: e.target.value })
          }} />
        </label>
      </div>
      {workDays && <p className="hint">{workDays}</p>}
      {alongside && <p className="hint">同一個工地還有：{alongside}</p>}
      {offWarning && (
        <p className="notice notice--warning" role="status">
          {offWarning}。{shiftedEntryText(calendar, input.startsOn, input.endsOn, input.sundayWork)}仍可儲存，記得跟師傅講好那幾天不進場。
        </p>
      )}
      <label className="checkbox">
        <input type="checkbox" checked={input.sundayWork} onChange={(e) => set({ sundayWork: e.target.checked })} />
        週日也上工
      </label>
      <label className="field">
        <span>師傅電話（選填）</span>
        <input className="input" type="tel" value={crewPhone} onChange={(e) => set({ crewPhone: e.target.value })} />
      </label>
      {orderDecidesPay && initialAmount && <p className="muted">議定工錢 {unbrokenMoney(initialAmount)}，要改請改發包單，師傅會再確認一次。</p>}
      {!orderDecidesPay && (
        <>
          <div className="chip-row" role="group" aria-label="工錢算法">
            <button type="button" className={`chip-link${byDay ? '' : ' chip-link--active'}`} aria-pressed={!byDay} onClick={() => agreed.chooseByDay(false)}>
              包工（講好總價）
            </button>
            <button type="button" className={`chip-link${byDay ? ' chip-link--active' : ''}`} aria-pressed={byDay} onClick={() => agreed.chooseByDay(true)}>
              點工（每工單價）
            </button>
          </div>
          <MoneyField label={byDay ? '每工單價（選填，NT$）' : '議定工錢（選填，NT$）'} placeholder={byDay ? '例：2800' : '例：65000'} value={pay} autoFocus={startsAtPay} onChange={setPay}>
            {agreed.hint && <span className="hint">{agreed.hint}</span>}
            <span className="hint">
              {byDay
                ? '一人做一天算一工，師傅在進場連結回報出工人數；業主看不到。'
                : '這位師傅看得到，業主看不到。'}
            </span>
          </MoneyField>
          <LookupNote need={agreed.lookup} loading="正在查上次的工錢…" failed="沒查到這位師傅上次的工錢，可以直接填。" />
          <MoneyReading text={pay} explained />
          <ExtrasInPay asks={asks} pay={amount ?? null} choices={choices} error={extrasMissed && undecided ? '先選追加的錢有沒有含在工錢裡' : ''} onChoose={setChoices} />
        </>
      )}
      {payLeftBehind !== null && (
        <p className="notice notice--action">
          <span>
            和{previousCrew}講的 {unbrokenMoney(payLeftBehind)} 沒有帶過來。
          </span>
          <button type="button" className="button button--secondary button--small" onClick={() => setPayDecided(true)}>
            一樣的工錢
          </button>
        </p>
      )}
      <ErrorText message={amount === undefined ? `${byDay ? '每工單價' : '議定工錢'}請填大於 0 的整數，或留空` : ''} />
      <label className="field">
        <span>備註（會一起傳給師傅）</span>
        <input className="input" placeholder="例：先拆舊磁磚、停車在後巷" value={input.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
      <StandardsField standards={standards} trade={trade} />
      <PhotoListField photos={photos} />
      <LookupNote need={bookings} loading="正在查這位師傅有沒有撞期…" failed="沒查到這位師傅那幾天有沒有別的工地。" />
      {bookings.conflicts.length > 0 && (
        <p className="notice notice--warning" role="status">
          {conflictNotice(input.crewName, bookings.conflicts)}
        </p>
      )}
      <ErrorText message={glance.about === input ? glance.text : ''} />
      {submission.failed && (
        <LoadRetryNotice text="資料沒載入完（施作規範、拍照清單、通訊錄、撞期或上次的工錢），現在存可能會漏，所以還沒儲存。" onRetry={submission.start} skipLabel="照樣儲存" onSkip={submission.skip} />
      )}
      {offersShift?.(input) && (
        <div className="stack">
          {inTheWay && <p className="text-warning">和後面的{inTheWay}撞在一起</p>}
          <button type="button" className={`button button--block ${inTheWay ? 'button--primary' : 'button--secondary'}`} disabled={handling || amount === undefined || !input.trade.trim() || !allLoaded(needs)} onClick={(event) => (undecided ? setExtrasMissed(true) : amount !== undefined && onShift?.(toSave(amount), event.currentTarget))}>
            後面的一起順延
          </button>
        </div>
      )}
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel ?? close}>
          {closeLabel}
        </button>
        <button type="submit" className={`button ${inTheWay ? 'button--secondary' : 'button--primary'}`} disabled={handling || amount === undefined || !input.trade.trim() || !input.startsOn} aria-busy={handling}>
          {handling ? '處理中…' : inTheWay ? '只改這一組' : submitLabel}
        </button>
      </div>
    </form>
  )
}

function pickedContact(contacts: CrewContact[], { crewName, trade }: CrewAssignmentInput): string {
  const listed = contactsByTrade(contacts).flatMap((group) => group.contacts.map((contact) => ({ trade: group.trade, contact })))
  const picked = crewName.trim() && listed.find((entry) => entry.contact.name === crewName.trim() && sameTrade(entry.trade, trade))
  return picked ? `${picked.contact.id}|${picked.trade}` : ''
}

function payAmountOf(text: string, max: number): number | null | undefined {
  if (!text.trim()) {
    return null
  }
  const amount = parseMoney(text)
  return amount !== null && amount > 0 && amount <= max ? amount : undefined
}

export default AssignmentForm

import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import { siteMaterialsApi } from '../api/siteMaterials.ts'
import type { MaterialOrder, OpenMaterialOrder, SiteMaterials } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import AskVendorLink from '../components/AskVendorLink.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import { MaterialOrderExpenseBadge, MaterialOrderExpenseForm } from '../components/MaterialOrderExpense.tsx'
import MaterialOrderRow from '../components/MaterialOrderRow.tsx'
import MaterialTimeline from '../components/MaterialTimeline.tsx'
import MoreRows from '../components/MoreRows.tsx'
import OrderSelectionNote from '../components/OrderSelectionNote.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ArrivalDayButton from '../components/ArrivalDayButton.tsx'
import VendorAskedNote from '../components/VendorAskedNote.tsx'
import WaitingMaterialRow from '../components/WaitingMaterialRow.tsx'
import { useArrivalDay } from '../components/useArrivalDay.tsx'
import { useRowMenu } from '../components/useRowMenu.tsx'
import { useVendorAsk } from '../components/useVendorAsk.tsx'
import { selectionsReminderMessage } from '../lib/clientReminders.ts'
import { foldRows } from '../lib/foldRows.ts'
import { todayInTaipei } from '../lib/format.ts'
import { materialOrderAlert, materialOrderCanExpense, materialOrderCrewDay, materialOrderDay, vendorBatchMessage } from '../lib/materialOrders.ts'
import { materialSteps } from '../lib/materialSteps.ts'
import { shareUrl } from '../lib/share.ts'
import {
  firstToHandle,
  groupSiteMaterials,
  orderedMaterial,
  remindedLately,
  siteMaterials,
  siteMaterialsTitle,
  stageCounts,
  stageLabels,
  waitingRow,
  whenLabels,
  whenNeeded,
  type MaterialStage,
  type MaterialWhen,
  type SiteMaterial,
} from '../lib/siteMaterials.ts'
import { waitsForVendor } from '../lib/vendorAsks.ts'
import '../styles/site-materials.css'
import { selectionsApi } from '../api/selections.ts'
import { errorMessage } from '../api/request.ts'
import { formatDay } from '../lib/dateText.ts'
import { materialOrderCasePath } from '../lib/casePlaces.ts'

type RowProps = {
  order: OpenMaterialOrder
  today: string
  urgent: boolean
  late: boolean
  first: boolean
  arrived: boolean
  busy: boolean
  open: boolean
  sameVendor: OpenMaterialOrder[]
  onToggle: () => void
  onArrived: () => void
  onUndo: () => void
  onPickVendor: () => void
  onChanged: (orders: MaterialOrder[]) => void
}

function AskVendorAboutAll({ vendor, orders, onAsked, className = '' }: { vendor: string; orders: OpenMaterialOrder[]; onAsked: () => void; className?: string }) {
  return (
    <LineShareLink className={`button ${className}`} message={vendorBatchMessage(vendor, orders)} onShared={onAsked}>
      {`LINE 一次問${vendor}（${orders.length} 項）`}
    </LineShareLink>
  )
}

function OpenOrderRow({ order, today, urgent, late, first, arrived, busy, open, sameVendor, onToggle, onArrived, onUndo, onPickVendor, onChanged }: RowProps) {
  const [expensing, setExpensing] = useState(false)
  const navigate = useNavigate()
  const vendor = order.vendor.trim()
  const alert = arrived ? '' : materialOrderAlert(order, today) || (urgent && !order.expectedOn ? `${materialOrderCrewDay(order)}，還沒有到貨日` : '')
  const steps = arrived ? [] : materialSteps(orderedMaterial(order, today), today)
  const place = { name: order.caseName, address: order.caseAddress }
  const day = order.expectedOn || alert ? materialOrderDay(order, today) : materialOrderCrewDay(order)
  const dated = order.expectedOn !== ''
  const waits = waitsForVendor(order, today)
  const askNow = urgent && !waits
  const arrival = useArrivalDay({ order, today, onSaved: (saved) => onChanged([saved]) })
  const asking = useVendorAsk({ today, onSaved: onChanged })
  const askThis = () => asking.ask([order])
  const askAll = sameVendor.length > 1
  const { menu } = useRowMenu({
    subject: order.item,
    actions: [
      { label: '到案件修改', onSelect: () => void navigate(materialOrderCasePath(order.caseId)) },
      ...asking.forget(order),
      ...(askAll ? [{ label: `只看${vendor}`, onSelect: onPickVendor }] : []),
    ],
  })
  function startDating() {
    arrival.start()
    if (!open) {
      onToggle()
    }
  }

  return (
    <MaterialOrderRow
      title={order.item}
      meta={
        <>
          {!arrived && day && <span className={steps.length > 0 ? 'visually-hidden' : undefined}>{day}・</span>}
          {[order.caseName, vendor].filter(Boolean).join('・')}
        </>
      }
      timeline={steps.length > 0 && <MaterialTimeline steps={steps} today={today} />}
      alert={arrival.warns && open ? '' : alert}
      alertTone={!first ? 'plain' : late ? 'danger' : 'warning'}
      first={first}
      badge={arrived && <span className="badge badge--confirmed">今天到貨</span>}
      note={
        <>
          {!arrived && <VendorAskedNote order={order} today={today} />}
          <OrderSelectionNote order={order} />
        </>
      }
      photoId={order.photoId}
      open={open || expensing}
      onToggle={onToggle}
      action={
        !arrived &&
        (askNow ? (
          <AskVendorLink order={order} place={place} beside main={first} onAsked={askThis} />
        ) : (
          (waits || !dated) && !(open && arrival.choosing) && <ArrivalDayButton order={order} main={first} onStart={startDating} />
        ))
      }
      below={asking.notice}
    >
      <span className="muted">{[`${formatDay(order.orderedOn)}下訂`, order.trade && `${order.trade}用`, order.note].filter(Boolean).join('・')}</span>
      <MaterialOrderExpenseBadge order={order} />
      {expensing ? (
        <MaterialOrderExpenseForm
          order={order}
          onCancel={() => setExpensing(false)}
          onRecorded={(recorded) => {
            setExpensing(false)
            onChanged([recorded])
          }}
        />
      ) : arrived ? (
        <div className="card-foot">
          {materialOrderCanExpense(order) && (
            <button type="button" className="button button--primary button--small" aria-label={`記成支出：${order.item}`} onClick={() => setExpensing(true)}>
              記成支出
            </button>
          )}
          <button type="button" className="button button--secondary button--small" aria-label={`復原（改回未到）：${order.item}`} disabled={busy} onClick={onUndo}>
            復原（改回未到）
          </button>
        </div>
      ) : (
        <>
          {arrival.panel}
          <div className="card-foot">
            <button type="button" className="button button--primary button--small" aria-label={`已到貨：${order.item}`} disabled={busy} onClick={onArrived}>
              已到貨
            </button>
            {!arrival.choosing && (askNow || (dated && !waits)) && <ArrivalDayButton order={order} onStart={startDating} />}
            {!askNow && <AskVendorLink order={order} place={place} onAsked={askThis} />}
            {menu}
            {askAll && <AskVendorAboutAll vendor={vendor} orders={sameVendor} onAsked={() => asking.ask(sameVendor)} className="button--secondary button--small" />}
          </div>
        </>
      )}
    </MaterialOrderRow>
  )
}

function Chip({ label, count, active, onPick }: { label: string; count: number; active: boolean; onPick: () => void }) {
  return (
    <button type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} onClick={onPick}>
      {label} {count}
    </button>
  )
}

const pressingShown = 6

type Pick = { stage?: MaterialStage; vendor?: string }

function MaterialChips({ materials, stage, vendor, onPick }: { materials: SiteMaterial[]; stage: string; vendor: string; onPick: (pick: Pick) => void }) {
  const stages = stageCounts(materials)
  if (!vendor && stages.length < 2) {
    return null
  }
  return (
    <div className="chip-row" role="group" aria-label={vendor ? '依廠商篩選' : '依進度篩選'}>
      <Chip label="全部" count={materials.length} active={!stage && !vendor} onPick={() => onPick({})} />
      {vendor ? (
        <Chip label={vendor} count={materials.filter((material) => material.vendor === vendor).length} active onPick={() => onPick({})} />
      ) : (
        stages.map((entry) => <Chip key={entry.stage} label={stageLabels[entry.stage]} count={entry.count} active={stage === entry.stage} onPick={() => onPick(stage === entry.stage ? {} : { stage: entry.stage })} />)
      )}
    </div>
  )
}

function SiteMaterialsPage() {
  const [data, setData] = useState<SiteMaterials | null>(null)
  const [arrivedIds, setArrivedIds] = useState<Set<number>>(new Set())
  const [latest, setLatest] = useState<Map<number, MaterialOrder>>(new Map())
  const [reminded, setReminded] = useState<Map<number, string>>(new Map())
  const [openIds, setOpenIds] = useState<Set<number>>(new Set())
  const [unfolded, setUnfolded] = useState<MaterialWhen[]>([])
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [params, setParams] = useSearchParams()
  const vendor = params.get('vendor') ?? ''
  const stage = params.get('stage') ?? ''
  const today = todayInTaipei()
  const asking = useVendorAsk({ today, onSaved: remember })

  useEffect(() => {
    siteMaterialsApi
      .list()
      .then(setData)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  function pick(next: Pick) {
    setParams(next, { replace: true })
  }

  function toggleOpen(id: number) {
    setOpenIds((current) => new Set(current.has(id) ? [...current].filter((other) => other !== id) : [...current, id]))
  }

  function remember(orders: MaterialOrder[]) {
    setLatest((current) => new Map([...current, ...orders.map((order) => [order.id, order] as const)]))
  }

  async function toggle(order: OpenMaterialOrder, arrived: boolean) {
    setBusyId(order.id)
    try {
      remember([await (arrived ? selectionsApi.markMaterialOrderArrived(order.id) : selectionsApi.reopenMaterialOrder(order.id))])
      setArrivedIds((current) => {
        const next = new Set(current)
        if (arrived) {
          next.add(order.id)
        } else {
          next.delete(order.id)
        }
        return next
      })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusyId(null)
  }

  async function recordReminder(caseId: number) {
    try {
      const { lastRemindedAt } = await api.recordSelectionsReminder(caseId)
      setReminded((current) => new Map(current).set(caseId, lastRemindedAt ?? new Date().toISOString()))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  if (!data) {
    return (
      <main className="page page--with-bar page--wide stack">
        <PageHeader title={siteMaterialsTitle} backTo="/" />
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
        <AppNav />
      </main>
    )
  }

  const materials = siteMaterials(data, today)
  const now = (material: SiteMaterial): SiteMaterial => {
    if (material.stage === 'arrive') {
      return orderedMaterial({ ...material.order, ...latest.get(material.order.id) }, today)
    }
    const remindedAt = reminded.get(material.caseId)
    return material.stage === 'choose' && material.link && remindedAt ? { ...material, link: { ...material.link, lastRemindedAt: remindedAt } } : material
  }
  const missing = (material: SiteMaterial) => material.stage !== 'arrive' || !arrivedIds.has(material.order.id)
  const waiting = materials.map(now).filter(missing)
  const waitingOrders = waiting.flatMap((material) => (material.stage === 'arrive' ? [material.order] : []))
  const ordersOf = (name: string) => waitingOrders.filter((order) => name !== '' && order.vendor.trim() === name)
  const shown = materials.filter((material) => (vendor ? material.vendor === vendor : !stage || material.stage === stage))

  function materialRow(material: SiteMaterial, when: MaterialWhen) {
    const urgent = when === 'late' || when === 'tight'
    const isFirst = material.key === first
    if (material.stage !== 'arrive') {
      const link = material.stage === 'choose' && urgent && !remindedLately(material.link, today) ? material.link : undefined
      const remind = link && {
        count: link.count,
        message: selectionsReminderMessage({ name: link.caseName, clientName: link.clientName }, link.count, shareUrl(link.token), link.decisions),
        onReminded: () => void recordReminder(link.caseId),
      }
      return <WaitingMaterialRow key={material.key} row={waitingRow(material, today)} when={when} steps={materialSteps(material, today)} today={today} first={isFirst} remind={remind} />
    }
    const { order } = material
    return (
      <OpenOrderRow
        key={material.key}
        order={order}
        today={today}
        urgent={urgent}
        late={when === 'late'}
        first={isFirst}
        arrived={arrivedIds.has(order.id)}
        busy={busyId === order.id}
        open={openIds.has(order.id)}
        sameVendor={vendor ? [] : ordersOf(order.vendor.trim())}
        onToggle={() => toggleOpen(order.id)}
        onPickVendor={() => pick({ vendor: order.vendor.trim() })}
        onChanged={remember}
        onArrived={() => void toggle(order, true)}
        onUndo={() => void toggle(order, false)}
      />
    )
  }

  const groups = groupSiteMaterials(shown, today)
  const first = firstToHandle(shown.map(now).filter(missing), today)
  const openLater = Boolean(stage || vendor) || groups.every(({ when }) => when === 'later' || when === 'undated')
  const caseCount = new Set(waiting.map(({ caseId }) => caseId)).size
  return (
    <main className={`page page--with-bar${materials.length === 0 ? '' : ' page--wide desk'}`}>
      <PageHeader title={siteMaterialsTitle} backTo="/" />
      {materials.length === 0 ? (
        <p className="hint">排了進場的案件，料都到了。新的在案件「設計 → 選材」加選材或記下訂。</p>
      ) : (
        <>
          <div className="desk__side materials-overview">
            <p className="muted" role="status">
              {waiting.length === 0 ? '都標記到貨了' : `${caseCount} 個案件共 ${waiting.length} 項還沒到場`}
            </p>
            <MaterialChips materials={materials} stage={stage} vendor={vendor} onPick={pick} />
            {vendor && ordersOf(vendor).length > 1 && <AskVendorAboutAll vendor={vendor} orders={ordersOf(vendor)} onAsked={() => asking.ask(ordersOf(vendor))} className="button--line" />}
            {asking.notice}
            <ErrorText message={error} reveal />
          </div>
          <div className="desk__main">
            {groups.map(({ when, materials: listed }) => {
              const group = listed.map(now)
              const open = group.filter((material) => missing(material) && whenNeeded(material, today) === when).length
              const count = open > 0 && <span className="muted">{open} 項</span>
              const { first: listedFirst, hidden } = when === 'late' || when === 'tight' ? foldRows(group, Math.max(pressingShown, group.findIndex(({ key }) => key === first) + 1)) : { first: group, hidden: 0 }
              const allShown = unfolded.includes(when)
              const list = (
                <ul className="group">
                  {(allShown ? group : listedFirst).map((material) => materialRow(material, when))}
                  <MoreRows hidden={hidden} open={allShown} unit="項" onToggle={() => setUnfolded(allShown ? unfolded.filter((other) => other !== when) : [...unfolded, when])} />
                </ul>
              )
              if (when === 'later' || when === 'undated') {
                return (
                  <details key={`${when}-${stage}-${vendor}`} className="material-fold" aria-label={whenLabels[when]} open={openLater}>
                    <summary className="material-fold__summary">
                      <h2 className="section-title">
                        {whenLabels[when]} {count}
                      </h2>
                    </summary>
                    {list}
                  </details>
                )
              }
              return (
                <section key={when} className="stack" aria-label={whenLabels[when]}>
                  <h2 className="section-title">
                    {whenLabels[when]} {count}
                  </h2>
                  {list}
                </section>
              )
            })}
          </div>
        </>
      )}
      <AppNav />
    </main>
  )
}

export default SiteMaterialsPage

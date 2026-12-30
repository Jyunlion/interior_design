import { Fragment } from 'react'
import { planImageUrl } from '../../api/plans.ts'
import type { CrewCabinetLine, CrewDoorLine, CrewAirconLine, CrewLightLine, CrewOutletLine, SharedPlan, SiteWallDesk, SiteWallTrade } from '../../api/types.ts'
import { cabinetDetails, makingText } from '../../lib/cabinets.ts'
import { groupBySpace } from '../../lib/clientList.ts'
import { doorDetails, doorNameText, doorPending, doorsTotalText, swingHint, swingText } from '../../lib/doors.ts'
import { airconNameText, airconPending, airconsTotalText, coolingText } from '../../lib/aircons.ts'
import { amountText, lightDetails, lightPending, lightsTotalText, powerText } from '../../lib/lights.ts'
import { outletsTotalText } from '../../lib/outlets.ts'
import { openLists, pinLabels, scanUrl } from '../../lib/siteWall.ts'
import FittedSheet from './FittedSheet.tsx'
import SheetHead from './SheetHead.tsx'
import { SheetFoot, VisitDays, WorkTimes, type WallEdits } from './SheetParts.tsx'

type LabelOf = ReturnType<typeof pinLabels>

function OutletTable({ outlets, labelOf }: { outlets: CrewOutletLine[]; labelOf: LabelOf }) {
  const pinned = outlets.some(({ id }) => labelOf('outlet', id))
  return (
    <section>
      <h3>開關插座</h3>
      <p>高度從完成的地板往上量。{outletsTotalText(outlets)}</p>
      <table className="wall-sizes">
        <thead>
          <tr>
            {pinned && <th scope="col">圖號</th>}
            <th scope="col">種類</th>
            <th scope="col">數量</th>
            <th scope="col">離地 cm</th>
            <th scope="col">用途</th>
          </tr>
        </thead>
        <tbody>
          {groupBySpace(outlets).map(({ space, lines }) => (
            <Fragment key={space}>
              <tr className="wall-sizes__space">
                <th colSpan={pinned ? 5 : 4} scope="rowgroup">
                  {space}
                </th>
              </tr>
              {lines.map((line) => (
                <tr key={line.id}>
                  {pinned && <td>{labelOf('outlet', line.id)}</td>}
                  <td>
                    <strong>{line.kind}</strong>
                  </td>
                  <td className="wall-sizes__number">{line.quantity}</td>
                  <td className="wall-sizes__number">{line.heightCm ?? '問設計師'}</td>
                  <td>{[line.purpose, line.note].filter(Boolean).join('；')}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function LightTable({ lights }: { lights: CrewLightLine[] }) {
  return (
    <section>
      <h3>燈具</h3>
      <p>開孔前先對燈的實際尺寸。{lightsTotalText(lights)}</p>
      <table className="wall-sizes">
        <thead>
          <tr>
            <th scope="col">燈</th>
            <th scope="col">數量</th>
            <th scope="col">瓦數色溫</th>
            <th scope="col">位置與規格</th>
          </tr>
        </thead>
        <tbody>
          {groupBySpace(lights).map(({ space, lines }) => (
            <Fragment key={space}>
              <tr className="wall-sizes__space">
                <th colSpan={4} scope="rowgroup">
                  {space}
                </th>
              </tr>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td>
                    <strong>{line.kind}</strong>
                  </td>
                  <td className="wall-sizes__number">{amountText(line)}</td>
                  <td>{powerText(line)}</td>
                  <td>{[line.purpose, ...lightDetails(line).map(({ label, text }) => (label === '備註' ? text : `${label} ${text}`))].filter(Boolean).join('；')}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function DoorTable({ doors }: { doors: CrewDoorLine[] }) {
  return (
    <section>
      <h3>室內門</h3>
      <p>
        尺寸是門洞，單位公分，下料前到現場再量一次。{swingHint}
        {doorsTotalText(doors)}
      </p>
      <table className="wall-sizes">
        <thead>
          <tr>
            <th scope="col">門</th>
            <th scope="col">寬</th>
            <th scope="col">高</th>
            <th scope="col">開法</th>
            <th scope="col">材質、鎖、門止</th>
          </tr>
        </thead>
        <tbody>
          {groupBySpace(doors).map(({ space, lines }) => (
            <Fragment key={space}>
              <tr className="wall-sizes__space">
                <th colSpan={5} scope="rowgroup">
                  {space}
                </th>
              </tr>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td>
                    <strong>{doorNameText(line)}</strong>
                    {line.place && ` ${line.place}`}
                  </td>
                  <td className="wall-sizes__number">{line.widthCm}</td>
                  <td className="wall-sizes__number">{line.heightCm}</td>
                  <td>{swingText(line)}</td>
                  <td>
                    {doorDetails(line)
                      .map(({ label, text }) => (label === '備註' || label === '材質' ? text : `${label} ${text}`))
                      .join('；')}
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function AirconTable({ aircons }: { aircons: CrewAirconLine[] }) {
  return (
    <section>
      <h3>冷氣</h3>
      <p>封天花板前先試排水、確認管線位置。{airconsTotalText(aircons)}</p>
      <table className="wall-sizes">
        <thead>
          <tr>
            <th scope="col">室內機</th>
            <th scope="col">大小</th>
            <th scope="col">室外機</th>
            <th scope="col">排水</th>
            <th scope="col">電源、備註</th>
          </tr>
        </thead>
        <tbody>
          {groupBySpace(aircons).map(({ space, lines }) => (
            <Fragment key={space}>
              <tr className="wall-sizes__space">
                <th colSpan={5} scope="rowgroup">
                  {space}
                </th>
              </tr>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td>
                    <strong>{airconNameText(line)}</strong> {line.place}
                  </td>
                  <td className="wall-sizes__number">{coolingText(line.coolingW)}</td>
                  <td>{line.outdoor}</td>
                  <td>{line.drain}</td>
                  <td>{[line.power, line.alsoCools && `一起吹${line.alsoCools}`, line.note].filter(Boolean).join('；')}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function CabinetTable({ cabinets, labelOf }: { cabinets: CrewCabinetLine[]; labelOf: LabelOf }) {
  const pinned = cabinets.some(({ id }) => labelOf('cabinet', id))
  return (
    <section>
      <h3>櫃體</h3>
      <p>單位是公分，下料前到現場再量一次。</p>
      <table className="wall-sizes">
        <thead>
          <tr>
            {pinned && <th scope="col">圖號</th>}
            <th scope="col">櫃子</th>
            <th scope="col">寬</th>
            <th scope="col">深</th>
            <th scope="col">高</th>
            <th scope="col">做法</th>
          </tr>
        </thead>
        <tbody>
          {groupBySpace(cabinets).map(({ space, lines }) => (
            <Fragment key={space}>
              <tr className="wall-sizes__space">
                <th colSpan={pinned ? 6 : 5} scope="rowgroup">
                  {space}
                </th>
              </tr>
              {lines.map((line) => (
                <tr key={line.id}>
                  {pinned && <td>{labelOf('cabinet', line.id)}</td>}
                  <td>
                    <strong>{line.name}</strong>
                  </td>
                  <td className="wall-sizes__number">{line.widthCm}</td>
                  <td className="wall-sizes__number">{line.depthCm}</td>
                  <td className="wall-sizes__number">{line.toCeiling ? '到頂' : line.heightCm}</td>
                  <td>{[makingText(line), ...cabinetDetails(line).map(({ label, text }) => `${label} ${text}`), line.note].filter(Boolean).join('；')}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function PlanSheet({ desk, trade, plan, order, place, url, today }: { desk: SiteWallDesk; trade: string; plan: SharedPlan; order: string; place: string; url: string; today: string }) {
  const drawing = desk.drawings.find(({ id }) => id === plan.documentId)
  const name = [drawing?.title || '圖面', drawing && `第 ${drawing.version} 版`].filter(Boolean).join(' ')
  const others = plan.marks.flatMap((mark) => {
    const item = plan.items.find(({ kind, id }) => kind === mark.kind && id === mark.itemId)
    return item && item.kind === 'selection' ? [{ ...item, number: mark.number, key: mark.id }] : []
  })
  return (
    <FittedSheet label={`${trade}的圖面 ${name}`} className="wall-sheet--plan">
      <SheetHead title={trade} place={place} icon aside={<span>{[order, name].filter(Boolean).join(' ')}</span>} />
      <div className="wall-plan">
        <div className="wall-plan__drawing">
          <img src={planImageUrl(plan.documentId, plan.image)} alt={`${name}，標了 ${plan.marks.length} 處`} />
          {plan.marks.map(({ id, number, x, y }) => (
            <span key={id} className="wall-plan__pin" style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>
              {number}
            </span>
          ))}
        </div>
      </div>
      {others.length > 0 && (
        <ul className="wall-plan__legend">
          {others.map(({ key, number, space, title, detail }) => (
            <li key={key}>
              <b>{number}</b> {space} {title}
              {detail && `：${detail}`}
            </li>
          ))}
        </ul>
      )}
      <SheetFoot desk={desk} url={url} today={today} />
    </FittedSheet>
  )
}

type Props = { desk: SiteWallDesk; trade: SiteWallTrade; place: string; withPlans: boolean; today: string; edits?: WallEdits }

function TradeSheets({ desk, trade, place, withPlans, today, edits }: Props) {
  const plans = withPlans ? (trade.plans ?? []) : []
  const labelOf = pinLabels(plans)
  const url = desk.link.token && scanUrl(desk.link.token, trade)
  const open = openLists(trade)
  const lights = trade.lights.filter((line) => !lightPending(line))
  const doors = trade.doors.filter((line) => !doorPending(line))
  const aircons = trade.aircons.filter((line) => !airconPending(line))
  return (
    <>
      <FittedSheet label={`${trade.trade}的施工單`}>
        <SheetHead title={trade.trade} place={place} icon edit={edits?.place} />
        <ul className="wall-own-days">
          {trade.visits
            .filter(({ done }) => !done)
            .map((visit) => (
              <li key={visit.id}>
                <VisitDays {...visit} />
              </li>
            ))}
        </ul>
        <WorkTimes desk={desk} today={today} edit={edits?.times} />
        {trade.standards.length > 0 && (
          <section className="wall-notes">
            <h3>施工要求</h3>
            <ol>
              {trade.standards.map((standard) => (
                <li key={standard}>{standard}</li>
              ))}
            </ol>
          </section>
        )}
        {open && <p className="wall-open">{open}還有沒定案的，沒寫在這張上的先不要做，問設計師。</p>}
        {trade.outlets.length > 0 && <OutletTable outlets={trade.outlets} labelOf={labelOf} />}
        {lights.length > 0 && <LightTable lights={lights} />}
        {doors.length > 0 && <DoorTable doors={doors} />}
        {aircons.length > 0 && <AirconTable aircons={aircons} />}
        {trade.cabinets.length > 0 && <CabinetTable cabinets={trade.cabinets} labelOf={labelOf} />}
        <SheetFoot desk={desk} url={url} today={today} edits={edits} />
      </FittedSheet>
      {plans.map((plan, index) => (
        <PlanSheet key={plan.documentId} desk={desk} trade={trade.trade} plan={plan} order={plans.length > 1 ? `圖 ${index + 1}` : ''} place={place} url={url} today={today} />
      ))}
    </>
  )
}

export default TradeSheets

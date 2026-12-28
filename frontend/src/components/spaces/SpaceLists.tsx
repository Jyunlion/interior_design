import { Link } from 'react-router'
import type { CaseSpaces, PhotoSpot } from '../../api/types.ts'
import { isRequested, makingText, sizeText } from '../../lib/cabinets.ts'
import { clientItemStatusLabels } from '../../lib/clientItems.ts'
import { formatMoney, formatQuantity, todayInTaipei, unbrokenMoney } from '../../lib/format.ts'
import { gapsText, specText } from '../../lib/itemSizes.ts'
import { isAvoided, needBadge, needStatusLabel } from '../../lib/needs.ts'
import { heightText, heightUndecided, outletCount, requestedKind } from '../../lib/outlets.ts'
import { photoDay } from '../../lib/photoSpots.ts'
import { itemPath } from '../../lib/planPins.ts'
import type { SpreadPhoto } from '../../lib/proposalSpread.ts'
import { quotePath } from '../../lib/quoteLinks.ts'
import { quoteStatusLabels } from '../../lib/search.ts'
import { selectionPath } from '../../lib/selections.ts'
import { fromSpace } from '../../lib/spacePaths.ts'
import { doorAmountText, doorMissing, doorNameText, doorSizeMissing, doorSizeText, isRequestedDoor, swingMissing, swingText } from '../../lib/doors.ts'
import { airconAmountText, airconMissing, airconNameText, coolingText } from '../../lib/aircons.ts'
import { isRequestedAircon } from '../../lib/airconUnits.ts'
import { amountText, isRequestedLight, lightAmountText, lightMissing, powerText } from '../../lib/lights.ts'
import { cabinetUndecided, isDecision, outletName, type SpaceView } from '../../lib/spaceSheet.ts'
import { choiceSpec, quoteText, stateLabels } from '../../lib/surfaces.ts'
import DimensionedImage from '../DimensionedImage.tsx'
import SpaceRow from './SpaceRow.tsx'
import SpaceSection from './SpaceSection.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { listPath, itemSizesPath, clientItemsAnchor } from '../../lib/casePlaces.ts'

type Props = { caseId: number; view: SpaceView }

const detailOf = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join('・')

function Materials({ caseId, view: { sheet, surfaces, choices } }: Props) {
  return (
    <SpaceSection title="材料">
      {surfaces
        .filter(({ view }) => view.state !== 'unchosen')
        .map(({ key, surface, label, view, photo, to }) => {
          const { tone, label: state } = stateLabels[view.state]
          const settled = tone === 'muted' || tone === 'confirmed'
          return (
            <SpaceRow
              key={key}
              to={fromSpace(to, sheet.name)}
              label={label}
              title={view.state === 'skipped' ? '不做' : (view.choice?.item ?? view.title)}
              detail={[view.spec, view.amount ? quoteText(view.amount, surface) : '']}
              photo={photo}
              state={settled ? '' : state}
            />
          )
        })}
      {choices.map((choice) => (
        <SpaceRow
          key={choice.id}
          to={fromSpace(selectionPath(caseId, choice.id), sheet.name)}
          title={choice.item || choice.location}
          detail={[choiceSpec(choice)]}
          photo={choice.photoIds[0] ?? null}
          state={choice.status === 'confirmed' ? '' : stateLabels[choice.status].label}
        />
      ))}
    </SpaceSection>
  )
}

function Needs({ caseId, view: { sheet } }: Props) {
  return (
    <SpaceSection title="需求">
      {sheet.needs.map((need) => (
        <SpaceRow
          key={need.id}
          to={fromSpace(`${listPath('needs', caseId)}?item=${need.id}`, sheet.name)}
          label={need.priority === 'want' || isAvoided(need) ? '' : needBadge(need).label}
          title={need.text}
          detail={[need.clientNote]}
          state={isDecision(need) && need.status === 'open' ? needStatusLabel(need, 'open') : ''}
          done={need.status === 'skipped' ? needStatusLabel(need, 'skipped') : ''}
        />
      ))}
    </SpaceSection>
  )
}

function Cabinets({ caseId, view: { sheet } }: Props) {
  return (
    <SpaceSection title="櫃體" unit="座">
      {sheet.cabinets.map((cabinet) => (
        <SpaceRow
          key={cabinet.id}
          to={fromSpace(itemPath(caseId, { kind: 'cabinet', id: cabinet.id }), sheet.name)}
          title={cabinet.name}
          detail={isRequested(cabinet) ? [] : [makingText(cabinet), sizeText(cabinet), cabinet.door && `門板 ${cabinet.door}`]}
          state={cabinetUndecided(cabinet) ? (isRequested(cabinet) ? '業主想加' : '缺尺寸') : ''}
        />
      ))}
    </SpaceSection>
  )
}

function Outlets({ caseId, view: { sheet } }: Props) {
  const count = outletCount(sheet.outlets)
  return (
    <SpaceSection title="開關插座" aside={count > 0 && `${count} 個`}>
      {sheet.outlets.map((outlet) => (
        <SpaceRow
          key={outlet.id}
          to={fromSpace(itemPath(caseId, { kind: 'outlet', id: outlet.id }), sheet.name)}
          title={outletName(outlet)}
          detail={outlet.kind === requestedKind ? [] : [outlet.purpose && outlet.kind, `×${outlet.quantity}`, outlet.heightCm !== null && heightText(outlet.heightCm)]}
          state={outlet.kind === requestedKind ? '業主想加' : heightUndecided(outlet) ? '高度沒定' : ''}
        />
      ))}
    </SpaceSection>
  )
}

function Lights({ caseId, view: { sheet } }: Props) {
  return (
    <SpaceSection title="燈具" aside={lightAmountText(sheet.lights)}>
      {sheet.lights.map((light) => (
        <SpaceRow
          key={light.id}
          to={fromSpace(`${listPath('lights', caseId)}?item=${light.id}`, sheet.name)}
          title={isRequestedLight(light) ? light.purpose : light.kind}
          detail={isRequestedLight(light) ? [] : [light.purpose, amountText(light), powerText(light)]}
          state={isRequestedLight(light) ? '業主想加' : lightMissing(light).length > 0 ? `${lightMissing(light).join('、')}沒定` : ''}
        />
      ))}
    </SpaceSection>
  )
}

function Doors({ caseId, view: { sheet } }: Props) {
  return (
    <SpaceSection title="室內門" aside={doorAmountText(sheet.doors)}>
      {sheet.doors.map((door) => (
        <SpaceRow
          key={door.id}
          to={fromSpace(`${listPath('doors', caseId)}?item=${door.id}`, sheet.name)}
          title={isRequestedDoor(door) ? door.place : doorNameText(door)}
          detail={isRequestedDoor(door) ? [] : [door.place, !doorSizeMissing(door) && doorSizeText(door), !swingMissing(door) && swingText(door), door.finish]}
          state={isRequestedDoor(door) ? '業主想加' : doorMissing(door).length > 0 ? `${doorMissing(door).join('、')}沒定` : ''}
        />
      ))}
    </SpaceSection>
  )
}

function Aircons({ caseId, view: { sheet } }: Props) {
  return (
    <SpaceSection title="冷氣" aside={airconAmountText(sheet.aircons)}>
      {sheet.aircons.map((aircon) => (
        <SpaceRow
          key={aircon.id}
          to={fromSpace(`${listPath('aircons', caseId)}?item=${aircon.id}`, sheet.name)}
          title={isRequestedAircon(aircon) ? aircon.place : airconNameText(aircon)}
          detail={isRequestedAircon(aircon) ? [] : [aircon.place, aircon.coolingW !== null && coolingText(aircon.coolingW), aircon.outdoor && `室外機在${aircon.outdoor}`, aircon.drain]}
          state={isRequestedAircon(aircon) ? '業主想加' : airconMissing(aircon).length > 0 ? `${airconMissing(aircon).join('、')}沒定` : ''}
        />
      ))}
    </SpaceSection>
  )
}

function Items({ caseId, view: { sheet } }: Props) {
  return (
    <SpaceSection title="家電家具與自備品">
      {sheet.items.map((item) => (
        <SpaceRow
          key={item.id}
          to={fromSpace(item.needsSize ? itemSizesPath(caseId) : `/cases/${caseId}?tab=selections#${clientItemsAnchor}`, sheet.name)}
          title={item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name}
          detail={[item.needsSize && specText(item.size), item.specNote]}
          state={item.needsSize ? gapsText(item.size.gaps, item.size) : ''}
          done={item.status === 'pending' ? '' : clientItemStatusLabels[item.status]}
        />
      ))}
    </SpaceSection>
  )
}

function QuoteLines({ caseId, view: { sheet }, quote }: Props & Pick<CaseSpaces, 'quote'>) {
  if (!quote) {
    return null
  }
  const to = fromSpace(quotePath(quote.id, caseId), sheet.name)
  return (
    <SpaceSection
      title="報價"
      aside={detailOf(`第 ${quote.version} 版`, quoteStatusLabels[quote.status], quote.changes > 0 && `含 ${quote.changes} 張變更單`)}
      foot={
        <p className="space-subtotal">
          小計 <strong>{formatMoney(sheet.subtotal)}</strong>
        </p>
      }
    >
      {sheet.quoteLines.map((line, index) => (
        <SpaceRow
          key={index}
          to={to}
          title={line.name}
          detail={[line.brandModel, `${formatQuantity(line.quantityMilli)} ${line.unit} × ${unbrokenMoney(line.unitPrice)}`]}
          amount={formatMoney(line.amount)}
        />
      ))}
    </SpaceSection>
  )
}

function Punches({ caseId, view: { sheet } }: Props) {
  const open = sheet.punches.filter(({ status }) => status === 'open')
  const inOrder = [...open, ...sheet.punches.filter(({ status }) => status !== 'open')]
  return (
    <SpaceSection title="缺失" aside={open.length > 0 && `${open.length} 件沒修好`}>
      {inOrder.map((punch) => (
        <SpaceRow
          key={punch.id}
          to={fromSpace(itemPath(caseId, { kind: 'punch', id: punch.id }), sheet.name)}
          title={punch.description}
          detail={[punch.trade]}
          photo={punch.photoIds[0] ?? null}
          state={punch.status === 'open' ? '沒修好' : ''}
          done={punch.status === 'fixed' ? '修好了' : ''}
        />
      ))}
    </SpaceSection>
  )
}

function SpotCard({ caseId, space, spot, today }: { caseId: number; space: string; spot: PhotoSpot; today: string }) {
  const [first] = spot.photos
  const last = spot.photos.at(-1)
  const shown = [first, ...(last && last !== first ? [last] : [])].filter(Boolean)
  return (
    <Link className={`space-spot${shown.length > 1 ? ' space-spot--pair' : ''}`} to={fromSpace(`/cases/${caseId}/spots/${spot.id}`, space)}>
      <span className="space-spot__photos">
        {shown.map((photo) => (
          <span key={photo.id}>
            <DimensionedImage photoId={photo.id} src={thumbUrl(photoUrl(photo.id))} alt="" loading="lazy" />
            <span className="space-spot__day">{photoDay(photo, today)}</span>
          </span>
        ))}
      </span>
      <span className="space-spot__name">
        {spot.name}・{spot.photos.length} 張
      </span>
    </Link>
  )
}

type PhotosProps = Props & { site: SpreadPhoto[]; onOpen: (at: number) => void }

function Photos({ caseId, view: { sheet }, site, onOpen }: PhotosProps) {
  const today = todayInTaipei()
  if (sheet.spots.length === 0 && site.length === 0) {
    return null
  }
  return (
    <section className="space-section" aria-label="照片">
      <h2 className="section-title">照片</h2>
      {sheet.spots.length > 0 && (
        <div className="space-spots">
          {sheet.spots.map((spot) => (
            <SpotCard key={spot.id} caseId={caseId} space={sheet.name} spot={spot} today={today} />
          ))}
        </div>
      )}
      {site.length > 0 && (
        <div className="space-site">
          {site.map(({ item, label }, index) => (
            <button key={index} type="button" aria-label={`看大圖：${label}`} onClick={() => onOpen(index)}>
              <DimensionedImage photoId={item.photoId} src={thumbUrl(photoUrl(item.photoId))} alt="" draggable={false} loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

function SpaceLists({ quote, ...props }: PhotosProps & Pick<CaseSpaces, 'quote'>) {
  return (
    <>
      <Materials {...props} />
      <Needs {...props} />
      <Cabinets {...props} />
      <Outlets {...props} />
      <Lights {...props} />
      <Doors {...props} />
      <Aircons {...props} />
      <Items {...props} />
      <QuoteLines {...props} quote={quote} />
      <Punches {...props} />
      <Photos {...props} />
    </>
  )
}

export default SpaceLists

import type { ClientOutlets, OutletAdditionInput, OutletLine, ShareQuestions } from '../../api/types.ts'
import { wholeHome } from '../../lib/clientList.ts'
import { blankOutletRequest, maxOutletPurpose, openOutlets, outletChanges, outletsTotalText, outletTitle, requestListed, requestTitle } from '../../lib/outlets.ts'
import OutletVersion from '../OutletVersion.tsx'
import SpacePicker from '../SpacePicker.tsx'
import ClientListView, { type ClientListDesk } from './ClientListView.tsx'
import { OutletTotals } from './EquipmentSymbols.tsx'
import OutletLineText from './OutletLineText.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'

const desk: ClientListDesk<OutletLine, OutletAdditionInput> = {
  storage: 'outlet',
  name: '開關插座表',
  unit: '項',
  intro: '每個空間要裝的開關和插座都在這裡，高度是從完成的地板往上量。請對照平常會用到的電器，看數量夠不夠、高度順不順手。',
  hint: '確認後，水電師傅會照這張表配線；封牆以後要再加或移位，就要敲牆重做。這不是報價單，費用以報價單為準。',
  onHold: '改好之前，師傅不會照這份做。',
  title: outletTitle,
  changes: outletChanges,
  openRows: openOutlets,
  noteOf: (line) => line.clientNote,
  noteLabel: (line) => line.purpose || line.kind,
  noteExample: '例：想再高一點，避開床頭櫃',
  total: (lines) => outletsTotalText(lines) && <OutletTotals lines={lines} />,
  line: (line) => <OutletLineText line={line} />,
  version: (lines) => <OutletVersion lines={lines} />,
  addLabel: '想多裝一個',
  addMissing: '請先寫要用在哪裡',
  blank: blankOutletRequest,
  isBlank: (request) => !request.purpose.trim(),
  tidied: (request) => ({ space: request.space.trim() || wholeHome, purpose: request.purpose.trim() }),
  cleared: (request) => ({ ...request, purpose: '' }),
  listed: (lines, added, request) => requestListed([...lines.filter((line) => line.addedByClient), ...added], request),
  additionTitle: requestTitle,
  addition: (request) => (
    <p className="need-line">
      <span className="group__title">{requestTitle(request)}</span>
    </p>
  ),
  fields: (value, spaces, onChange) => (
    <>
      <SpacePicker value={value.space} spaces={spaces} onChange={(space) => onChange({ ...value, space })} />
      <label className="field">
        <span>想在哪裡多裝、用來做什麼</span>
        <input className="input" maxLength={maxOutletPurpose} value={value.purpose} placeholder="例：餐桌下面想要一個，用電磁爐" enterKeyHint="done" onChange={(e) => onChange({ ...value, purpose: e.target.value })} />
      </label>
    </>
  ),
  confirm: shareApi.confirmOutlets,
  askChange: shareApi.askOutletsChange,
  read: (view) => view.outlets,
}

function OutletsView({ token, outlets, questions, onUpdated }: UpdateProps & { outlets: ClientOutlets; questions?: ShareQuestions }) {
  return <ClientListView token={token} list={outlets} desk={desk} questions={questions} onUpdated={onUpdated} />
}

export default OutletsView

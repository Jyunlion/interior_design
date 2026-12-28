import type { ClientDoors, DoorAdditionInput, DoorLine, ShareQuestions } from '../../api/types.ts'
import { wholeHome } from '../../lib/clientList.ts'
import { blankDoorRequest, doorChanges, doorRequestListed, doorRequestTitle, doorsTotalText, doorTitle, maxDoorPlace, openDoors, swingHint } from '../../lib/doors.ts'
import { doorTexts } from '../../lib/plainTerms.ts'
import DoorVersion from '../DoorVersion.tsx'
import SpacePicker from '../SpacePicker.tsx'
import ClientListView, { type ClientListDesk } from './ClientListView.tsx'
import DoorLineText from './DoorLineText.tsx'
import PlainTerms from './PlainTerms.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'

const desk: ClientListDesk<DoorLine, DoorAdditionInput> = {
  storage: 'door',
  name: '室內門表',
  unit: '項',
  intro: `每一樘門的大小、往哪邊開、材質和鎖都在這裡。尺寸是牆上預留的門洞，門會再小一點。${swingHint}想想推開門會不會打到床、櫃子或馬桶。沒問題就按最下面的確認；想改的點那一項寫備註，再按「這份還要改，請設計師修改」。`,
  hint: '確認後，木工和門廠會照這張表做；門框釘好、門訂做以後再改大小或開的方向，就要重做。這不是報價單，費用以報價單為準。',
  onHold: '改好之前，師傅不會照這份做。',
  title: doorTitle,
  changes: doorChanges,
  openRows: openDoors,
  noteOf: (line) => line.clientNote,
  noteLabel: (line) => line.place || line.kind,
  noteExample: '例：想改成往外拉、想要可以上鎖',
  total: doorsTotalText,
  line: (line) => <DoorLineText line={line} />,
  explained: (lines) => <PlainTerms texts={lines.flatMap(doorTexts)} />,
  version: (lines) => <DoorVersion lines={lines} />,
  addLabel: '想多加一樘門',
  addMissing: '請先寫想加在哪裡',
  blank: blankDoorRequest,
  isBlank: (request) => !request.place.trim(),
  tidied: (request) => ({ space: request.space.trim() || wholeHome, place: request.place.trim() }),
  cleared: (request) => ({ ...request, place: '' }),
  listed: (lines, added, request) => doorRequestListed([...lines.filter((line) => line.addedByClient), ...added], request),
  additionTitle: doorRequestTitle,
  addition: (request) => (
    <p className="need-line">
      <span className="group__title">{doorRequestTitle(request)}</span>
    </p>
  ),
  fields: (value, spaces, onChange) => (
    <>
      <SpacePicker value={value.space} spaces={spaces} onChange={(space) => onChange({ ...value, space })} />
      <label className="field">
        <span>想加在哪裡、想怎麼用</span>
        <input className="input" maxLength={maxDoorPlace} value={value.place} placeholder="例：廚房和餐廳中間想要一樘拉門" enterKeyHint="done" onChange={(e) => onChange({ ...value, place: e.target.value })} />
      </label>
    </>
  ),
  confirm: shareApi.confirmDoors,
  askChange: shareApi.askDoorsChange,
  read: (view) => view.doors,
}

function DoorsView({ token, doors, questions, onUpdated }: UpdateProps & { doors: ClientDoors; questions?: ShareQuestions }) {
  return <ClientListView token={token} list={doors} desk={desk} questions={questions} onUpdated={onUpdated} />
}

export default DoorsView

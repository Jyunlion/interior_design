import type { AirconAdditionInput, AirconLine, ClientAircons, ShareQuestions } from '../../api/types.ts'
import { airconChanges, airconRequestListed, airconRequestTitle, airconsTotalText, airconTitle, blankAirconRequest, maxAirconPlace, openAircons } from '../../lib/aircons.ts'
import { wholeHome } from '../../lib/clientList.ts'
import { airconTexts } from '../../lib/plainTerms.ts'
import AirconVersion from '../AirconVersion.tsx'
import SpacePicker from '../SpacePicker.tsx'
import AirconLineText from './AirconLineText.tsx'
import ClientListView, { type ClientListDesk } from './ClientListView.tsx'
import PlainTerms from './PlainTerms.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'

const desk: ClientListDesk<AirconLine, AirconAdditionInput> = {
  storage: 'aircon',
  name: '冷氣配置表',
  unit: '項',
  intro: '每台冷氣裝在哪裡、多大、室外機放哪裡、水往哪裡排都在這裡。kW 是冷房能力，數字越大越能冷大空間。想想躺在床上、坐在沙發時會不會直吹，室外機的聲音會不會吵到房間。沒問題就按最下面的確認；想改的點那一項寫備註，再按「這份還要改，請設計師修改」。',
  hint: '確認後，冷氣師傅和水電會照這張表配管、拉電；天花板封起來以後再換位置，就要拆開重做。這不是報價單，費用以報價單為準。',
  onHold: '改好之前，師傅不會照這份做。',
  title: airconTitle,
  changes: airconChanges,
  openRows: openAircons,
  noteOf: (line) => line.clientNote,
  noteLabel: (line) => line.place || line.kind,
  noteExample: '例：不要對著床吹、想用原本那台',
  total: airconsTotalText,
  line: (line) => <AirconLineText line={line} />,
  explained: (lines) => <PlainTerms texts={lines.flatMap(airconTexts)} />,
  version: (lines) => <AirconVersion lines={lines} />,
  addLabel: '想多加一台冷氣',
  addMissing: '請先寫想加在哪裡',
  blank: blankAirconRequest,
  isBlank: (request) => !request.place.trim(),
  tidied: (request) => ({ space: request.space.trim() || wholeHome, place: request.place.trim() }),
  cleared: (request) => ({ ...request, place: '' }),
  listed: (lines, added, request) => airconRequestListed([...lines.filter((line) => line.addedByClient), ...added], request),
  additionTitle: airconRequestTitle,
  addition: (request) => (
    <p className="need-line">
      <span className="group__title">{airconRequestTitle(request)}</span>
    </p>
  ),
  fields: (value, spaces, onChange) => (
    <>
      <SpacePicker value={value.space} spaces={spaces} onChange={(space) => onChange({ ...value, space })} />
      <label className="field">
        <span>想加在哪裡、為什麼想加</span>
        <input className="input" maxLength={maxAirconPlace} value={value.place} placeholder="例：書房下午很熱，想多一台" enterKeyHint="done" onChange={(e) => onChange({ ...value, place: e.target.value })} />
      </label>
    </>
  ),
  confirm: shareApi.confirmAircons,
  askChange: shareApi.askAirconsChange,
  read: (view) => view.aircons,
}

function AirconsView({ token, aircons, questions, onUpdated }: UpdateProps & { aircons: ClientAircons; questions?: ShareQuestions }) {
  return <ClientListView token={token} list={aircons} desk={desk} questions={questions} onUpdated={onUpdated} />
}

export default AirconsView

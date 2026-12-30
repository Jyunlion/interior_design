import type { ClientLights, LightAdditionInput, LightLine, ShareQuestions } from '../../api/types.ts'
import { wholeHome } from '../../lib/clientList.ts'
import { blankLightRequest, lightChanges, lightRequestListed, lightRequestTitle, lightsTotalText, lightTitle, maxLightPurpose, openLights } from '../../lib/lights.ts'
import LightVersion from '../LightVersion.tsx'
import SpacePicker from '../SpacePicker.tsx'
import ClientListView, { type ClientListDesk } from './ClientListView.tsx'
import { LightTotals } from './EquipmentSymbols.tsx'
import LightLineText from './LightLineText.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'

const desk: ClientListDesk<LightLine, LightAdditionInput> = {
  storage: 'light',
  name: '燈具表',
  unit: '項',
  intro: '每個空間用哪些燈、幾盞都在這裡。色溫的數字越小越黃、越大越白：3000K 是溫暖的黃光，4000K 接近自然光，6500K 是白光。',
  hint: '確認後，師傅會照這張表開孔、裝燈；天花板開了孔再改位置或加燈，就要重做。這不是報價單，費用以報價單為準。',
  onHold: '改好之前，師傅不會照這份做。',
  title: lightTitle,
  changes: lightChanges,
  openRows: openLights,
  noteOf: (line) => line.clientNote,
  noteLabel: (line) => line.purpose || line.kind,
  noteExample: '例：想要亮一點、可以調光',
  total: (lines) => lightsTotalText(lines) && <LightTotals lines={lines} />,
  line: (line) => <LightLineText line={line} />,
  version: (lines) => <LightVersion lines={lines} />,
  addLabel: '想多加一盞燈',
  addMissing: '請先寫想加在哪裡',
  blank: blankLightRequest,
  isBlank: (request) => !request.purpose.trim(),
  tidied: (request) => ({ space: request.space.trim() || wholeHome, purpose: request.purpose.trim() }),
  cleared: (request) => ({ ...request, purpose: '' }),
  listed: (lines, added, request) => lightRequestListed([...lines.filter((line) => line.addedByClient), ...added], request),
  additionTitle: lightRequestTitle,
  addition: (request) => (
    <p className="need-line">
      <span className="group__title">{lightRequestTitle(request)}</span>
    </p>
  ),
  fields: (value, spaces, onChange) => (
    <>
      <SpacePicker value={value.space} spaces={spaces} onChange={(space) => onChange({ ...value, space })} />
      <label className="field">
        <span>想加在哪裡、什麼時候會用到</span>
        <input className="input" maxLength={maxLightPurpose} value={value.purpose} placeholder="例：沙發旁想要一盞看書的燈" enterKeyHint="done" onChange={(e) => onChange({ ...value, purpose: e.target.value })} />
      </label>
    </>
  ),
  confirm: shareApi.confirmLights,
  askChange: shareApi.askLightsChange,
  read: (view) => view.lights,
}

function LightsView({ token, lights, questions, onUpdated }: UpdateProps & { lights: ClientLights; questions?: ShareQuestions }) {
  return <ClientListView token={token} list={lights} desk={desk} questions={questions} onUpdated={onUpdated} />
}

export default LightsView

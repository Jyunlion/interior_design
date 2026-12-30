import type { CabinetAdditionInput, CabinetLine, ClientCabinets, ShareQuestions } from '../../api/types.ts'
import { blankCabinetRequest, cabinetChanges, cabinetListed, cabinetTitle, maxCabinetName, openCabinets } from '../../lib/cabinets.ts'
import { wholeHome } from '../../lib/clientList.ts'
import { fitsText } from '../../lib/cabinetHolds.ts'
import CabinetSpec from '../CabinetSpec.tsx'
import CabinetVersion from '../CabinetVersion.tsx'
import SpacePicker from '../SpacePicker.tsx'
import { cabinetTexts } from '../../lib/plainTerms.ts'
import PlainTerms from './PlainTerms.tsx'
import ClientListView, { type ClientListDesk } from './ClientListView.tsx'
import { CabinetPicture, PicturedLine } from './ItemPictures.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'

function Fits({ cabinet }: { cabinet: CabinetLine }) {
  const text = fitsText(cabinet)
  return (
    text && (
      <p>
        <strong>放得下：</strong>
        {text}（照尺寸估的）
      </p>
    )
  )
}

const desk: ClientListDesk<CabinetLine, CabinetAdditionInput> = {
  storage: 'cabinet',
  name: '櫃體表',
  unit: '座',
  intro: '家裡要做的每一座櫃子都在這裡。請對照要收的東西，看尺寸夠不夠、門板和五金是不是您要的。',
  hint: '確認後，師傅會照這張表下料；下料以後要改尺寸就得重做。這不是報價單，費用以報價單為準。',
  onHold: '改好之前，師傅不會照這份做。',
  title: cabinetTitle,
  changes: cabinetChanges,
  openRows: openCabinets,
  noteOf: (line) => line.clientNote,
  noteLabel: (line) => line.name,
  noteExample: '例：想多一格放吸塵器',
  line: (line) => (
    <PicturedLine picture={<CabinetPicture cabinet={line} />}>
      <CabinetSpec cabinet={line} />
      <Fits cabinet={line} />
      {line.note && <p className="muted pre-wrap">備註：{line.note}</p>}
    </PicturedLine>
  ),
  explained: (lines) => <PlainTerms texts={lines.flatMap(cabinetTexts)} />,
  version: (lines) => <CabinetVersion lines={lines} />,
  addLabel: '想多做一個櫃子',
  addMissing: '請先寫想做什麼櫃子',
  blank: blankCabinetRequest,
  isBlank: (request) => !request.name.trim(),
  tidied: (request) => ({ space: request.space.trim() || wholeHome, name: request.name.trim() }),
  cleared: (request) => ({ ...request, name: '' }),
  listed: (lines, added, request) => cabinetListed([...lines, ...added], request),
  additionTitle: cabinetTitle,
  addition: (request) => (
    <p className="need-line">
      <span className="group__title">{cabinetTitle(request)}</span>
    </p>
  ),
  fields: (value, spaces, onChange) => (
    <>
      <SpacePicker value={value.space} spaces={spaces} onChange={(space) => onChange({ ...value, space })} />
      <label className="field">
        <span>想做什麼櫃子、收什麼</span>
        <input className="input" maxLength={maxCabinetName} value={value.name} placeholder="例：收行李箱的高櫃" enterKeyHint="done" onChange={(event) => onChange({ ...value, name: event.target.value })} />
      </label>
    </>
  ),
  confirm: shareApi.confirmCabinets,
  askChange: shareApi.askCabinetsChange,
  read: (view) => view.cabinets,
}

function CabinetsView({ token, cabinets, questions, onUpdated }: UpdateProps & { cabinets: ClientCabinets; questions?: ShareQuestions }) {
  return <ClientListView token={token} list={cabinets} desk={desk} questions={questions} onUpdated={onUpdated} />
}

export default CabinetsView

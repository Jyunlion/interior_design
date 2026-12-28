import type { ClientNeeds, NeedAdditionInput, NeedLine, ShareQuestions } from '../../api/types.ts'
import { wholeHome } from '../../lib/clientList.ts'
import { alreadyListed, needChanges, needTitle, skippedLabel } from '../../lib/needs.ts'
import NeedFields from '../NeedFields.tsx'
import NeedPriorityBadge from '../NeedPriorityBadge.tsx'
import NeedVersion from '../NeedVersion.tsx'
import ClientListView, { type ClientListDesk } from './ClientListView.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'

const desk: ClientListDesk<NeedLine, NeedAdditionInput> = {
  storage: 'need',
  name: '需求清單',
  unit: '項',
  intro: '設計師把您說過的需求整理在這裡。請看有沒有漏掉或寫錯，可以補上沒列到的，沒問題就按最下面的確認；有要改的，點那一項寫備註，再按「這份還要改，請設計師修改」。',
  hint: '確認後，設計師會照這份清單做設計和報價。這不是報價單，要做哪些、多少錢，以報價單為準；之後想加減都可以再說。',
  onHold: '改好之前，設計師不會照這份做設計。',
  title: needTitle,
  changes: needChanges,
  noteOf: (line) => line.note,
  noteLabel: (line) => line.text,
  noteExample: '例：要放得下吸塵器和行李箱',
  line: (line) => (
    <>
      <p className="need-line">
        <span className="group__title">{line.text}</span> <NeedPriorityBadge need={line} />
      </p>
      {line.skipReason && <p className="muted">{skippedLabel(line)}：{line.skipReason}</p>}
    </>
  ),
  version: (lines) => <NeedVersion lines={lines} />,
  addLabel: '補上沒列到的需求',
  addMissing: '請先寫需求',
  blank: { space: wholeHome, text: '', priority: 'want' },
  isBlank: (need) => !need.text.trim(),
  tidied: (need) => ({ ...need, space: need.space.trim() || wholeHome, text: need.text.trim() }),
  cleared: (need) => ({ ...need, text: '', priority: 'want' }),
  listed: (lines, added, need) => alreadyListed([...lines, ...added], need),
  additionTitle: needTitle,
  addition: (need) => (
    <p className="need-line">
      <span className="group__title">{needTitle(need)}</span> <NeedPriorityBadge need={need} />
    </p>
  ),
  fields: (value, spaces, onChange) => <NeedFields value={value} spaces={spaces} textLabel="還想要什麼" placeholder="例：玄關要能坐著穿鞋" priorityFollowsText onChange={onChange} />,
  confirm: shareApi.confirmNeeds,
  askChange: shareApi.askNeedsChange,
  read: (view) => view.needs,
}

function NeedsView({ token, needs, questions, onUpdated }: UpdateProps & { needs: ClientNeeds; questions?: ShareQuestions }) {
  return <ClientListView token={token} list={needs} desk={desk} questions={questions} onUpdated={onUpdated} />
}

export default NeedsView

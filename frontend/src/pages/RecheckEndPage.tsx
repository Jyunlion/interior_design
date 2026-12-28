import PageHeader from '../components/PageHeader.tsx'
import CrewSends from '../components/walk/CrewSends.tsx'
import WalkLoad from '../components/walk/WalkLoad.tsx'
import { openItemsByTrade, recheckMessage } from '../lib/punch.ts'
import { recheckResult, recheckResultText, sentBack, stillSending } from '../lib/punchWalk.ts'
import { type OpenWalk, punchTabPath, usePunchWalk } from '../lib/usePunchWalk.ts'

function RecheckEnd({ of, items, drafts }: OpenWalk) {
  const back = sentBack(items)
  const open = items.filter(({ status }) => status === 'open').length
  const waiting = stillSending(drafts)
  const result = recheckResultText(recheckResult(items, drafts))
  return (
    <main className="page page--with-bar">
      <PageHeader title={waiting === 0 && open === 0 ? '缺失都改好了' : '複驗結果'} backTo={punchTabPath(of.id)} />
      {result && <p className="recheck-result">{result}</p>}
      {back.length > 0 && (
        <ul className="group" aria-label="還要改的項目">
          {back.map((item) => (
            <li key={item.id} className="group__item">
              <span className="group__title">{[item.location, item.description].filter(Boolean).join('　')}</span>
              {item.recheck?.note && <span className="muted">{item.recheck.note}</span>}
            </li>
          ))}
        </ul>
      )}
      <CrewSends of={of} title={back.length > 0 ? '再請師傅改' : '告訴業主'} groups={openItemsByTrade(back)} waiting={waiting} messageOf={recheckMessage} clientFirst={waiting === 0 && open === 0} />
    </main>
  )
}

function RecheckEndPage() {
  const { load, walk, caseId } = usePunchWalk()
  return walk ? <RecheckEnd {...walk} /> : <WalkLoad title="複驗結果" load={load} backTo={punchTabPath(caseId)} />
}

export default RecheckEndPage

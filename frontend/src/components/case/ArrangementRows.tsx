import { Link } from 'react-router'
import { moveInApi } from '../../api/moveIn.ts'
import type { ArrangementInput, CaseMoveIn, CaseMoveInArrangement } from '../../api/types.ts'
import { arrangeBy, leftOutReason, trackedAsClientItems } from '../../lib/arrangements.ts'
import { monthDay } from '../../lib/dateText.ts'
import type { RowEditors } from '../../lib/useRowEditors.ts'
import RowEditor from '../RowEditor.tsx'
import ArrangementForm from './ArrangementForm.tsx'

type Props = {
  caseId: number
  arrangements: CaseMoveInArrangement[]
  rows: RowEditors
  today: string
  run: (change: () => Promise<CaseMoveIn>) => Promise<boolean>
  onChanged: (view: CaseMoveIn) => void
}

const newRow = 'arrange-new'

function ArrangementRows({ caseId, arrangements, rows, today, run, onChanged }: Props) {
  if (arrangements.length === 0) {
    return null
  }
  const listed = arrangements.filter(({ hidden }) => !hidden)
  const hidden = arrangements.filter((arrangement) => arrangement.hidden)
  const done = listed.filter(({ doneOn }) => doneOn).length

  async function save(row: string, change: () => Promise<CaseMoveIn>) {
    const saved = await run(change)
    if (saved) {
      rows.close(row)
    }
    return saved
  }

  return (
    <section className="move-in-card__arrange" aria-labelledby={`arrange-${caseId}`}>
      <div className="move-in-card__arrange-head">
        <h3 id={`arrange-${caseId}`}>搬進來之前業主要辦的事</h3>
        <span className="muted">
          業主辦好 {done}／{listed.length} 件
        </span>
      </div>
      <ul className="group">
        {listed.map((arrangement) => {
          const row = `arrange-${arrangement.key}`
          const tracked = trackedAsClientItems(arrangement)
          return (
            <li key={arrangement.key} className="move-in-row">
              <div className="move-in-row__line">
                <div className="group__main">
                  <span className="group__title">{arrangement.name}</span>
                  <span className={arrangement.doneOn ? 'arrange-ticked' : 'muted'}>{arrangement.doneOn ? `✓ 業主 ${monthDay(arrangement.doneOn)} 打勾` : arrangeBy(arrangement, today)}</span>
                  {arrangement.doneFor && <span className="text-warning">打勾時搬家是 {monthDay(arrangement.doneFor)}，請業主確認日子要不要改</span>}
                  {tracked && <span className="muted">{tracked}已列在業主自備品</span>}
                </div>
                <button type="button" className="button button--quiet button--small" aria-label={`改${arrangement.name}`} aria-expanded={rows.isOpen(row)} onClick={() => rows.toggle(row)}>
                  {rows.isOpen(row) ? '收起' : '改'}
                </button>
              </div>
              <RowEditor rows={rows} row={row}>
                <ArrangementForm
                  arrangement={arrangement}
                  onSave={(input: ArrangementInput) => save(row, () => moveInApi.changeArrangement(caseId, arrangement.key, input))}
                  onDelete={arrangement.own ? () => moveInApi.dropArrangement(caseId, arrangement.key).then(onChanged) : undefined}
                  onClose={() => rows.close(row)}
                />
              </RowEditor>
            </li>
          )
        })}
      </ul>
      <div className="move-in-card__arrange-foot">
        {hidden.length > 0 && (
          <div className="move-in-card__hidden">
            <span className="muted">這案不用業主辦：</span>
            {hidden.map((arrangement) => (
              <button key={arrangement.key} type="button" className="chip-link" onClick={() => void run(() => moveInApi.changeArrangement(caseId, arrangement.key, { name: arrangement.name, daysBefore: arrangement.daysBefore ?? null, hidden: false }))}>
                ＋ {arrangement.name}
              </button>
            ))}
          </div>
        )}
        {hidden.filter(leftOutReason).map((arrangement) => (
          <p key={arrangement.key} className="muted">
            {arrangement.name}：{leftOutReason(arrangement)}。{arrangement.leftOut === 'deposit' && <Link to={`/cases/${caseId}?tab=deposits`}>看押金</Link>}
          </p>
        ))}
        <RowEditor rows={rows} row={newRow}>
          <ArrangementForm onSave={(input) => save(newRow, () => moveInApi.addArrangement(caseId, input))} onClose={() => rows.close(newRow)} />
        </RowEditor>
        {!rows.isOpen(newRow) && (
          <button type="button" className="button button--secondary button--small" onClick={() => rows.open(newRow)}>
            ＋ 加一件要業主辦的事
          </button>
        )}
      </div>
    </section>
  )
}

export default ArrangementRows

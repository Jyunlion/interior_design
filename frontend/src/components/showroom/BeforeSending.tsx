import { Link } from 'react-router'
import { selectionPath } from '../../lib/selections.ts'
import { orderedText, type TripCandidates, type WalkItem } from '../../lib/showroom.ts'

type Props = { caseId: number; candidates: TripCandidates; unnamed: boolean }

function titles(items: WalkItem[]): string {
  return items.map(({ title }) => title).join('、')
}

function BeforeSending({ caseId, candidates: { sent, leftOut, unpriced }, unnamed }: Props) {
  const ordered = sent.filter((item) => item.ordered)
  return (
    <div className="showroom-before">
      <p className="hint">連結只列這 {sent.length} 項：{titles(sent)}</p>
      {leftOut.length > 0 && <p className="hint">這趟沒拍新的，這次不傳：{titles(leftOut)}</p>}
      {unpriced.length > 0 && (
        <div className="notice notice--warning">
          <strong>{unpriced.length} 項還有沒寫價差的</strong>
          <p>業主看不出要不要加錢。先補再傳，也可以直接傳。</p>
          <ul>
            {unpriced.map(({ key, title, options }) => (
              <li key={key}>
                <Link to={selectionPath(caseId, (options.find(({ priceDelta }) => typeof priceDelta !== 'number') ?? options[0]).id)}>補價差：{title}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {ordered.map((item) => (
        <p key={item.key} className="text-warning">
          {item.title}：{orderedText(item)}
        </p>
      ))}
      {unnamed && <p className="hint">還沒補型號的，業主會看到「型號見照片」。</p>}
    </div>
  )
}

export default BeforeSending

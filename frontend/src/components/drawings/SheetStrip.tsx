import type { CaseDocument } from '../../api/types.ts'
import type { CompareView } from '../../lib/sheetPins.ts'

type Props = {
  versions: CaseDocument[]
  shownId: number
  comparedId: number
  compareView: CompareView
  lines: boolean
  onShow: (documentId: number) => void
  onCompare: (documentId: number) => void
  onCompareView: (view: CompareView) => void
}

function SheetStrip({ versions, shownId, comparedId, compareView, lines, onShow, onCompare, onCompareView }: Props) {
  if (versions.length < 2) {
    return null
  }
  const [latest, ...older] = versions
  const compared = older.find(({ id }) => id === comparedId)
  if (!compared) {
    return (
      <div className="chip-strip" role="group" aria-label="版本">
        {versions.map(({ id, version }) => (
          <button key={id} type="button" className={`chip-link${id === shownId ? ' chip-link--active' : ''}`} aria-pressed={id === shownId} onClick={() => onShow(id)}>
            第 {version} 版
          </button>
        ))}
        <button type="button" className="chip-link sheet-versions__compare" onClick={() => onCompare(shownId === latest.id ? older[0].id : shownId)}>
          比較兩版
        </button>
      </div>
    )
  }
  const views: { view: CompareView; label: string }[] = [
    { view: 'old', label: `第 ${compared.version} 版` },
    ...(lines ? [{ view: 'split' as const, label: '左右對照' }] : []),
    { view: 'new', label: `第 ${latest.version} 版` },
  ]
  return (
    <>
      <div className="segmented sheet-versions__views" role="group" aria-label="比較兩版">
        {views.map(({ view, label }) => (
          <button key={view} type="button" className={`segmented__option${view === compareView ? ' segmented__option--active' : ''}`} aria-pressed={view === compareView} onClick={() => onCompareView(view)}>
            {label}
          </button>
        ))}
      </div>
      <div className="chip-strip">
        {older.length > 1 &&
          older.map(({ id, version }) => (
            <button key={id} type="button" className={`chip-link${id === comparedId ? ' chip-link--active' : ''}`} aria-pressed={id === comparedId} onClick={() => onCompare(id)}>
              和第 {version} 版比
            </button>
          ))}
        <button type="button" className="chip-link sheet-versions__compare" onClick={() => onCompare(0)}>
          結束比較
        </button>
      </div>
    </>
  )
}

export default SheetStrip

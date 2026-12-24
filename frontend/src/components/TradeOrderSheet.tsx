import { groupItems, moveSection } from '../lib/itemGroups.ts'
import { followsSiteOrder, orderByTrade, type DraftItem } from '../lib/items.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import '../styles/add-items.css'

type Props = { items: DraftItem[]; onChange: (items: DraftItem[]) => void; onClose: () => void }

function TradeOrderSheet({ items, onChange, onClose }: Props) {
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })
  const groups = groupItems(items)
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉工種順序" onClick={onClose} />
      <div ref={sheet} className="sheet sheet--short trade-order" role="dialog" aria-modal="true" aria-label="工種順序" tabIndex={-1}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">業主看到的工種順序</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <ol className="group">
          {groups.map(({ section, count }, index) => (
            <li key={section} className="trade-order__row">
              <span className="group__title">{section}</span>
              <span className="muted">{count} 項</span>
              <button type="button" className="button button--quiet button--small" aria-label={`${section}上移`} disabled={index === 0} onClick={() => onChange(moveSection(items, section, -1))}>
                上移
              </button>
              <button type="button" className="button button--quiet button--small" aria-label={`${section}下移`} disabled={index === groups.length - 1} onClick={() => onChange(moveSection(items, section, 1))}>
                下移
              </button>
            </li>
          ))}
        </ol>
        {!followsSiteOrder(items) && (
          <button type="button" className="button button--secondary button--block" onClick={() => onChange(orderByTrade(items))}>
            依施工順序排
          </button>
        )}
      </div>
    </>
  )
}

export default TradeOrderSheet

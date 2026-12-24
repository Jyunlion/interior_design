import { useId, useState } from 'react'
import type { DraftItem } from '../../lib/items.ts'
import { pastedLumpText, pasteFieldNames, pickedAtFirst, readLines, type PasteBase, type PasteField, type PasteLine, type PasteSetup } from '../../lib/pasteItems.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'

type Props = {
  table: string[][]
  setup: PasteSetup
  base: PasteBase
  trades: string[]
  needsTrade: (setup: PasteSetup, lines: PasteLine[]) => boolean
  onAdd: (items: DraftItem[]) => void
  onClose: () => void
}

const pickableFields: PasteField[] = ['name', 'brandModel', 'note', 'space', 'quantity', 'unit', 'unitPrice', 'amount', 'unitCost', 'trade', 'number', 'skip']

const kindNotes: Record<PasteLine['kind'], string> = { item: '', trade: '工種', total: '合計列', above: '表頭以上' }

function PasteSheet({ table, setup: firstSetup, base: firstBase, trades, needsTrade, onAdd, onClose }: Props) {
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })
  const [setup, setSetup] = useState(firstSetup)
  const [trade, setTrade] = useState(firstBase.trade)
  const [choices, setChoices] = useState<Record<number, boolean>>({})
  const tradesId = useId()
  const base = { ...firstBase, trade: trade.trim() }
  const lines = readLines(table, setup, base)
  const picked = lines.filter((line) => choices[line.id] ?? pickedAtFirst(line))
  const left = lines.filter((line) => line.kind !== 'trade' && !picked.includes(line)).length
  const problems = picked.filter((line) => line.problems.length > 0).length
  const shownColumns = setup.columns.flatMap((_, index) => (table.some((row) => row[index]) ? [index] : []))
  const named = setup.columns.includes('name')

  function changeColumn(index: number, field: PasteField) {
    setSetup({ ...setup, columns: setup.columns.map((current, at) => (at === index ? field : current === field ? 'skip' : current)) })
  }

  function cellClass(line: PasteLine, index: number): string | undefined {
    const field = setup.columns[index]
    if (field === 'skip') {
      return 'paste-table__skipped'
    }
    const number = field === 'quantity' || field === 'unitPrice' || field === 'unitCost' || field === 'amount'
    const bad = line.kind === 'item' && (line.badFields as PasteField[]).includes(field)
    return [number && 'paste-table__number', bad && 'paste-table__bad'].filter(Boolean).join(' ') || undefined
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉貼上的表格" onClick={onClose} />
      <div ref={sheet} className="sheet paste-sheet" role="dialog" aria-modal="true" aria-label="確認貼上的表格" tabIndex={-1}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">確認貼上的表格</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            不貼了
          </button>
        </div>
        {needsTrade(setup, readLines(table, setup, firstBase)) && (
          <label className="field paste-sheet__trade">
            <span>加到哪個工種</span>
            <input className="input" list={tradesId} value={trade} placeholder="例：木作" onChange={(event) => setTrade(event.target.value)} />
            <datalist id={tradesId}>
              {trades.map((choice) => (
                <option key={choice} value={choice} />
              ))}
            </datalist>
          </label>
        )}
        <div className="paste-sheet__scroll">
          <table className="paste-table">
            <thead>
              <tr>
                <td />
                {shownColumns.map((index) => (
                  <th key={index} scope="col">
                    <select className="paste-table__field" aria-label={`第 ${index + 1} 欄是`} value={setup.columns[index]} onChange={(event) => changeColumn(index, event.target.value as PasteField)}>
                      {pickableFields.map((field) => (
                        <option key={field} value={field}>
                          {pasteFieldNames[field]}
                        </option>
                      ))}
                    </select>
                  </th>
                ))}
                <td />
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const chosen = picked.includes(line)
                const note = line.kind === 'item' ? line.problems.join('、') : kindNotes[line.kind]
                return (
                  <tr key={line.id} className={line.kind === 'trade' ? 'paste-table__trade' : chosen ? undefined : 'paste-table__left'}>
                    <td>
                      {line.kind !== 'trade' && (
                        <input type="checkbox" aria-label={`貼上「${line.text}」`} checked={chosen} onChange={(event) => setChoices({ ...choices, [line.id]: event.target.checked })} />
                      )}
                    </td>
                    {shownColumns.map((index) => (
                      <td key={index} className={cellClass(line, index)}>
                        {table[line.id][index]}
                      </td>
                    ))}
                    <td className={line.kind === 'item' ? 'paste-table__problem' : 'muted'}>{note || pastedLumpText(line, table[line.id], setup)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <div className="paste-sheet__footer">
          <p className="muted" role="status">
            {[!named && '先選哪一欄是項目', problems > 0 && `${problems} 列要再確認，會標在表格裡`, left > 0 && `${left} 列沒勾，不會加入`].filter(Boolean).join('；')}
          </p>
          <button type="button" className="button button--primary" disabled={picked.length === 0 || !named} onClick={() => onAdd(picked.map(({ item }) => item))}>
            加入 {picked.length} 項
          </button>
        </div>
      </div>
    </>
  )
}

export default PasteSheet

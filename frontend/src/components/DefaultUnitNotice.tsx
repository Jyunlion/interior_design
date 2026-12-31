import { useEffect, useRef } from 'react'
import type { CatalogItem } from '../api/types.ts'
import { defaultUnitMatches } from '../lib/defaultUnit.ts'
import type { DraftItem } from '../lib/items.ts'
import { revealMessage } from '../lib/reveal.ts'
import DefaultUnitRows from './DefaultUnitRows.tsx'

type Props = {
  drafts: DraftItem[]
  catalog: CatalogItem[]
  onApply: (key: string, match: CatalogItem) => void
  onSend: () => void
}

function DefaultUnitNotice({ drafts, catalog, onApply, onSend }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const matches = defaultUnitMatches(drafts, catalog)

  useEffect(() => {
    revealMessage(element.current)
  }, [])

  return (
    <div ref={element} className="notice notice--warning stack" role="alert">
      <p>{matches.length > 0 ? `${matches.length} 項還是預設單位「式」，項目庫有對應的單位與單價` : '都已套用項目庫，確認數量後再送出'}</p>
      <DefaultUnitRows matches={matches} onApply={onApply} />
      <div className="button-row button-row--split">
        <button type="button" className={matches.length > 0 ? 'button button--quiet' : 'button button--secondary'} onClick={onSend}>
          {matches.length > 0 ? '照樣送出' : '送出'}
        </button>
      </div>
    </div>
  )
}

export default DefaultUnitNotice

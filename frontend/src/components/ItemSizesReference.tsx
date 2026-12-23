import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { ClientItem } from '../api/types.ts'
import { askedItems, dimensionsText, gapsText, itemSizesPath, missingSizes, voltageText } from '../lib/itemSizes.ts'
import ErrorText from './ErrorText.tsx'
import '../styles/item-sizes.css'

function factsText({ size }: ClientItem): string {
  return [dimensionsText(size), voltageText(size.voltage), size.gaps.length > 0 && gapsText(size.gaps, size), size.changed && '業主改過'].filter(Boolean).join('・')
}

function ItemSizesReference({ caseId }: { caseId: number }) {
  const [items, setItems] = useState<ClientItem[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api
      .listClientItems(caseId)
      .then((found) => active && setItems(askedItems(found.items).sort((a, b) => a.id - b.id)))
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [caseId])

  if (!items) {
    return <ErrorText message={error} />
  }
  const missing = missingSizes(items).length
  return (
    <section className="size-reference" aria-label="家電家具尺寸">
      <Link className="size-reference__title" to={itemSizesPath(caseId)}>
        <span>家電家具尺寸{items.length === 0 ? '：還沒問業主' : missing > 0 ? `，還缺 ${missing} 項` : ''}</span>
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
      {items.length > 0 && (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <strong>{item.name}</strong> <span>{factsText(item)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default ItemSizesReference

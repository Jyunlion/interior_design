import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { ClientItem } from '../api/types.ts'
import { askedItems, dimensionsText, gapsText, missingSizes, voltageText } from '../lib/itemSizes.ts'
import ErrorText from './ErrorText.tsx'
import '../styles/item-sizes.css'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'
import { itemSizesPath } from '../lib/casePlaces.ts'

function factsText({ size }: ClientItem): string {
  return [dimensionsText(size), voltageText(size.voltage), size.gaps.length > 0 && gapsText(size.gaps, size), size.changed && '業主改過'].filter(Boolean).join('・')
}

function ItemSizesReference({ caseId }: { caseId: number }) {
  const [items, setItems] = useState<ClientItem[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    casePageApi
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
  if (items.length === 0) {
    return (
      <Link className="size-reference size-reference__title" to={itemSizesPath(caseId)}>
        <span>家電家具尺寸：還沒問業主</span>
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
    )
  }
  return (
    <section aria-label="家電家具尺寸">
      <details className="size-reference">
        <summary className="size-reference__title">家電家具尺寸{missing > 0 ? `，還缺 ${missing} 項` : ''}</summary>
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <strong>{item.name}</strong> <span>{factsText(item)}</span>
            </li>
          ))}
        </ul>
        <Link className="button button--quiet button--small" to={itemSizesPath(caseId)}>
          去填尺寸
        </Link>
      </details>
    </section>
  )
}

export default ItemSizesReference

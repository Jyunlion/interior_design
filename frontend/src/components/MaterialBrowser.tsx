import { useEffect, useState, type ReactNode, type Ref } from 'react'
import { errorMessage, materialPhotoUrl, materialsApi, thumbUrl } from '../api/client.ts'
import type { Material } from '../api/types.ts'
import { filterMaterials, materialTrades, materialVendorLine } from '../lib/materials.ts'
import '../styles/materials.css'
import ErrorText from './ErrorText.tsx'

export function MaterialSummary({ material }: { material: Material }) {
  const vendorLine = materialVendorLine(material)
  return (
    <>
      {material.photoIds.length > 0 ? (
        <img className="material-thumb" src={thumbUrl(materialPhotoUrl(material.photoIds[0]))} alt="" loading="lazy" />
      ) : (
        <span className="material-thumb material-thumb--blank">沒照片</span>
      )}
      <span className="group__main material-summary">
        <span className="group__title">{material.name}</span>
        {material.spec && <span>{material.spec}</span>}
        {vendorLine && <span className="muted">{vendorLine}</span>}
      </span>
    </>
  )
}

type Props = {
  empty: ReactNode
  renderRow: (material: Material) => ReactNode
}

function MaterialBrowser(props: Props) {
  const [materials, setMaterials] = useState<Material[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    materialsApi
      .list()
      .then((list) => active && setMaterials(list))
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [])

  if (!materials) {
    return error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>
  }
  return <MaterialList {...props} materials={materials} />
}

type ListProps = Props & { materials: Material[]; action?: ReactNode; ref?: Ref<HTMLUListElement> }

export function MaterialList({ materials, empty, renderRow, action, ref }: ListProps) {
  const [query, setQuery] = useState('')
  const [trade, setTrade] = useState('')
  if (materials.length === 0) {
    return empty
  }
  const trades = materialTrades(materials)
  const shown = filterMaterials(materials, query, trade)
  return (
    <>
      <div className="material-find">
        <input className="input" type="search" aria-label="搜尋材料庫" placeholder="搜尋名稱、型號、廠商" value={query} onChange={(event) => setQuery(event.target.value)} />
        {action}
      </div>
      {trades.length > 1 && (
        <div className="chip-row" role="group" aria-label="用工種篩選">
          {trades.map((filter) => (
            <button
              key={filter.trade}
              type="button"
              className={`chip-link${trade === filter.trade ? ' chip-link--active' : ''}`}
              aria-pressed={trade === filter.trade}
              onClick={() => setTrade(trade === filter.trade ? '' : filter.trade)}
            >
              {filter.trade}（{filter.count}）
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="empty">找不到符合的材料。</p>
      ) : (
        <ul ref={ref} className="group material-list" aria-label="材料">
          {shown.map((material) => (
            <li key={material.id}>{renderRow(material)}</li>
          ))}
        </ul>
      )}
    </>
  )
}

export default MaterialBrowser

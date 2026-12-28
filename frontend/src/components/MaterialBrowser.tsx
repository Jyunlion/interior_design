import { type ReactNode, type Ref, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { materialPhotoUrl, materialsApi } from '../api/materials.ts'
import type { Material } from '../api/types.ts'
import { everyMaterial, filterMaterials, type MaterialFind, materialPrice, materialTrades, materialVendorLine } from '../lib/materials.ts'
import { sameTrade } from '../lib/tradeKey.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/chip-strip.css'
import '../styles/library-find.css'
import '../styles/materials.css'
import ErrorText from './ErrorText.tsx'
import { thumbUrl } from '../api/fileUrls.ts'

export function MaterialCard({ material, busy }: { material: Material; busy?: ReactNode }) {
  const [photo] = material.photoIds
  const price = materialPrice(material)
  const vendorLine = materialVendorLine(material)
  return (
    <>
      <span className={`material-card__photo${photo === undefined ? ' material-card__photo--sample' : ''}`}>
        {photo === undefined ? <span aria-hidden="true">{material.name}</span> : <img src={thumbUrl(materialPhotoUrl(photo))} alt="" loading="lazy" decoding="async" />}
        {busy && <span className="material-card__busy">{busy}</span>}
      </span>
      <span className="material-card__name">{material.name}</span>
      {material.spec && <span className="material-card__spec">{material.spec}</span>}
      {price && <span className="material-card__price">{price}</span>}
      {vendorLine && <span className="material-card__vendor">{vendorLine}</span>}
    </>
  )
}

type Props = {
  empty: ReactNode
  renderTile: (material: Material) => ReactNode
}

function MaterialBrowser(props: Props) {
  const library = useLoaded('materials', materialsApi.list)
  const [find, setFind] = useState(everyMaterial)
  return <MaterialList {...props} materials={library.value} waiting={library.error ? <ErrorText message={library.error} /> : <p className="muted">載入中…</p>} find={find} onFind={setFind} />
}

type ListProps = Props & {
  materials: Material[] | null
  waiting: ReactNode
  find: MaterialFind
  onFind: (find: MaterialFind) => void
  action?: ReactNode
  ref?: Ref<HTMLUListElement>
}

export function MaterialList({ materials, waiting, find, onFind, empty, renderTile, action, ref }: ListProps) {
  const trades = useMemo(() => materialTrades(materials ?? []), [materials])
  const trade = trades.length > 1 ? (trades.find((filter) => sameTrade(filter.trade, find.trade))?.trade ?? '') : ''
  const shown = useMemo(() => filterMaterials(materials ?? [], { query: find.query, trade }), [materials, find.query, trade])
  const strip = useRef<HTMLDivElement>(null)
  const ready = materials !== null

  useLayoutEffect(() => {
    const chosen = ready && strip.current?.querySelector('[aria-pressed="true"]')
    if (strip.current && chosen) {
      strip.current.scrollLeft = chosen.getBoundingClientRect().left - strip.current.getBoundingClientRect().left - 16
    }
  }, [ready])

  if (materials?.length === 0) {
    return empty
  }
  return (
    <>
      <div className="library-find">
        <input
          className="input"
          type="search"
          aria-label="搜尋材料庫"
          placeholder="名稱、型號、廠商"
          value={find.query}
          onChange={(event) => onFind({ ...find, query: event.target.value })}
        />
        {action}
      </div>
      {trades.length > 1 && (
        <div ref={strip} className="chip-strip" role="group" aria-label="用工種篩選">
          {trades.map((filter) => {
            const active = trade === filter.trade
            return (
              <button key={filter.trade} type="button" className={`chip-link${active ? ' chip-link--active' : ''}`} aria-pressed={active} onClick={() => onFind({ ...find, trade: active ? '' : filter.trade })}>
                {filter.trade}（{filter.count}）
              </button>
            )
          })}
        </div>
      )}
      {!materials ? (
        waiting
      ) : shown.length === 0 ? (
        <p className="empty">找不到符合的材料。</p>
      ) : (
        <ul ref={ref} className="material-grid" aria-label="材料">
          {shown.map((material) => (
            <li key={material.id}>{renderTile(material)}</li>
          ))}
        </ul>
      )}
    </>
  )
}

export default MaterialBrowser

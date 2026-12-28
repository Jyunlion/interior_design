import { useState } from 'react'
import { Link } from 'react-router'
import { priceCheckApi } from '../../api/priceCheck.ts'
import { forgetPrices, pendingPrices, priceCheckPath } from '../../lib/pendingPrices.ts'
import { priceNews } from '../../lib/priceCheck.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import '../../styles/price-news.css'

function PriceNewsBar() {
  const [items, setItems] = useState(pendingPrices)
  const { value: check, phase, reload } = useLoaded(items.length > 0 ? 'price-news' : null, () => priceCheckApi.check({ items }))
  const news = check && priceNews(check)
  if (items.length === 0 || (phase !== 'failed' && !news)) {
    return null
  }

  function close() {
    forgetPrices()
    setItems([])
  }

  return (
    <aside className="price-news" aria-label="調價之後">
      <span className="group__main" role="status">
        <strong>{news ? news.title : '還沒查到有沒有報價用到'}</strong>
        {news && <span>{news.detail}</span>}
      </span>
      {news ? (
        <Link className="price-news__action" to={priceCheckPath}>
          {news.action}
        </Link>
      ) : (
        <button type="button" className="price-news__action" onClick={reload}>
          再試一次
        </button>
      )}
      <button type="button" className="price-news__close" aria-label="先不管調價" onClick={close}>
        ✕
      </button>
    </aside>
  )
}

export default PriceNewsBar

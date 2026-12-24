import { useEffect, useState } from 'react'
import { sessionApi } from '../api/request.ts'

function SiteBanner() {
  const [label, setLabel] = useState('')

  useEffect(() => {
    let cancelled = false
    sessionApi
      .health()
      .then((health) => {
        if (!cancelled && typeof health?.siteLabel === 'string') {
          setLabel(health.siteLabel)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!label) {
      return
    }
    const original = document.title
    document.title = `【${label}】${original}`
    return () => {
      document.title = original
    }
  }, [label])

  if (!label) {
    return null
  }
  return (
    <div className="site-banner" role="status">
      {label}：資料僅供測試，不是正式資料
    </div>
  )
}

export default SiteBanner

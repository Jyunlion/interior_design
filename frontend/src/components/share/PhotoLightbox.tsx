import { useEffect, useState } from 'react'
import { thumbUrl } from '../../api/fileUrls.ts'

type PhotoLightboxProps = {
  urls: string[]
  alt: string
}

function PhotoLightbox({ urls, alt }: PhotoLightboxProps) {
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    if (open === null) {
      return
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(null)
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open])

  if (urls.length === 0) {
    return null
  }
  const step = (delta: number) => setOpen((index) => (index === null ? null : (index + delta + urls.length) % urls.length))
  return (
    <>
      <div className="photo-grid">
        {urls.map((url, index) => (
          <button key={url} type="button" className="lightbox__thumb" onClick={() => setOpen(index)} aria-label={`放大第 ${index + 1} 張${alt}`}>
            <img src={thumbUrl(url)} alt={alt} loading="lazy" />
          </button>
        ))}
      </div>
      {open !== null && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={`${alt}（${open + 1}／${urls.length}）`}>
          <button type="button" className="lightbox__backdrop" aria-label="關閉照片" onClick={() => setOpen(null)} />
          <img className="lightbox__image" src={urls[open]} alt={alt} />
          <div className="lightbox__bar">
            {urls.length > 1 ? (
              <button type="button" className="button button--secondary button--small" onClick={() => step(-1)}>
                上一張
              </button>
            ) : (
              <span />
            )}
            <span className="lightbox__count">
              {open + 1}／{urls.length}
            </span>
            {urls.length > 1 ? (
              <button type="button" className="button button--secondary button--small" onClick={() => step(1)}>
                下一張
              </button>
            ) : (
              <span />
            )}
          </div>
          <button type="button" className="button button--primary lightbox__close" onClick={() => setOpen(null)}>
            關閉
          </button>
        </div>
      )}
    </>
  )
}

export default PhotoLightbox

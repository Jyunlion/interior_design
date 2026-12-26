import { useEffect, useState, type ChangeEvent } from 'react'
import type { StudioLogo } from '../api/types.ts'
import { logoAlt } from '../lib/logoAlt.ts'
import { isLogoType, logoAccept, shrinkLogo } from '../lib/logoResize.ts'
import ErrorText from './ErrorText.tsx'
import '../styles/studio-logo.css'
import { studioLogoApi } from '../api/studioLogo.ts'
import { studioLogoUrl } from '../api/fileUrls.ts'
import { errorMessage } from '../api/request.ts'

function StudioLogoField({ studioName, onLogo }: { studioName: string; onLogo?: (logo: StudioLogo | null) => void }) {
  const [logo, setLogo] = useState<StudioLogo | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    studioLogoApi
      .get()
      .then((response) => {
        setLogo(response.logo ?? null)
        onLogo?.(response.logo ?? null)
        setLoaded(true)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [onLogo])

  async function change(action: () => Promise<{ logo: StudioLogo | null }>, done: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const next = (await action()).logo ?? null
      setLogo(next)
      onLogo?.(next)
      setLoaded(true)
      setConfirming(false)
      setNotice(done)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    if (!isLogoType(file)) {
      setNotice('')
      setError('標誌只能用 PNG、JPG 或 WebP 圖片')
      return
    }
    void change(async () => studioLogoApi.save(await shrinkLogo(file)), '標誌已更新')
  }

  return (
    <div className="field" role="group" aria-labelledby="studio-logo-label">
      <span id="studio-logo-label">標誌（選填）</span>
      {logo && (
        <div className="studio-logo-preview">
          <img className="studio-logo" src={studioLogoUrl(logo)} width={logo.width} height={logo.height} alt={logoAlt(studioName)} />
        </div>
      )}
      {confirming ? (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" disabled={busy} onClick={() => setConfirming(false)}>
            取消
          </button>
          <button type="button" className="button button--danger" disabled={busy} onClick={() => void change(studioLogoApi.remove, '標誌已移除')}>
            確定移除標誌
          </button>
        </div>
      ) : (
        <div className="button-row">
          <label className="button button--secondary" aria-disabled={busy}>
            {busy ? '上傳中…' : logo ? '更換標誌' : '上傳標誌'}
            <input className="visually-hidden" type="file" accept={logoAccept} disabled={busy || (!loaded && !error)} onChange={handleFile} />
          </label>
          {logo && (
            <button type="button" className="button button--danger-text" disabled={busy} onClick={() => setConfirming(true)}>
              移除標誌
            </button>
          )}
        </div>
      )}
      <p className="hint">選好就會存。PNG 去背最好看；師傅的連結不會顯示。</p>
      <p className="hint" role="status">
        {notice}
      </p>
      <ErrorText message={error} />
    </div>
  )
}

export default StudioLogoField

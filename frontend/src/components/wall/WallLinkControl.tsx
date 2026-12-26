import { useState } from 'react'
import { siteWallApi } from '../../api/siteWall.ts'
import type { SiteWallLink } from '../../api/types.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'

type Ask = 'renew' | 'stop'

const asks: Record<Ask, { text: string; confirm: string; run: (caseId: number) => Promise<SiteWallLink> }> = {
  renew: { text: '已經貼出去的紙會掃不到，要重印。', confirm: '確定換新的', run: siteWallApi.renewLink },
  stop: { text: '已經貼出去的紙會掃不到，之後印的也不放 QR code。', confirm: '確定停用', run: siteWallApi.stopLink },
}

type Props = { caseId: number; link: SiteWallLink; onChange: (link: SiteWallLink) => void }

function WallLinkControl({ caseId, link, onChange }: Props) {
  const [asking, setAsking] = useState<Ask | null>(null)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()

  function change(work: (caseId: number) => Promise<SiteWallLink>) {
    void run(async () => {
      try {
        onChange(await work(caseId))
        setAsking(null)
        setError('')
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })
  }

  return (
    <section className="wall-options__part">
      <h2>QR code</h2>
      <p className="muted">掃得到最新日期、施工要求和確認過的尺寸；看不到須知、工錢、地址和業主。</p>
      <ErrorText message={error} />
      {!link.token && (
        <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => change(siteWallApi.createLink)}>
          放上 QR code
        </button>
      )}
      {link.token && !asking && (
        <div className="button-row">
          <a className="button button--secondary button--small" href={`/s/${link.token}`} target="_blank" rel="noreferrer">
            看掃到的畫面
          </a>
          <button type="button" className="button button--quiet button--small" onClick={() => setAsking('renew')}>
            換新的
          </button>
          <button type="button" className="button button--quiet button--small" onClick={() => setAsking('stop')}>
            停用
          </button>
        </div>
      )}
      {asking && (
        <div className="notice notice--warning stack">
          <p>{asks[asking].text}</p>
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary button--small" onClick={() => setAsking(null)}>
              先不要
            </button>
            <button type="button" className="button button--danger button--small" disabled={busy} onClick={() => change(asks[asking].run)}>
              {asks[asking].confirm}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export default WallLinkControl

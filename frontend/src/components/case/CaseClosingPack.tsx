import { useState } from 'react'
import type { Case } from '../../api/types.ts'
import { closingPackMessage, closingPackUrl } from '../../lib/closingPack.ts'
import { copyText, lineShareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'

function CaseClosingPack({ caseData }: { caseData: Case }) {
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  if (!caseData.acceptedAt) {
    return null
  }
  const message = link ? closingPackMessage(caseData, link) : ''

  async function prepare() {
    try {
      const { token } = await casePageApi.progressLink(caseData.id)
      setLink(closingPackUrl(window.location.origin, token))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <section className="card stack" aria-labelledby="case-closing-title">
      <h2 id="case-closing-title" className="section-title">
        結案資料
      </h2>
      <p className="muted">保固卡、保養須知、點交、最終圖面與付款紀錄，驗收後給業主。</p>
      {link ? (
        <div className="stack">
          <a className="button button--line button--block" href={lineShareUrl(message)} target="_blank" rel="noreferrer">
            傳到 LINE
          </a>
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary button--small" onClick={async () => setCopied(await copyText(message))}>
              {copied ? '已複製' : '複製文字'}
            </button>
            <a className="button button--secondary button--small" href={link} target="_blank" rel="noreferrer">
              預覽結案資料
            </a>
          </div>
        </div>
      ) : (
        <button type="button" className="button button--secondary" onClick={() => void prepare()}>
          準備結案資料連結
        </button>
      )}
      <ErrorText message={error} />
    </section>
  )
}

export default CaseClosingPack

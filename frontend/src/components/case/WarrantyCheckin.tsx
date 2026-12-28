import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import type { Case, Warranty, WarrantyCheckin as WarrantyCheckinData } from '../../api/types.ts'
import { formatNearDate } from '../../lib/format.ts'
import { scrollBehavior } from '../../lib/reveal.ts'
import { lineShareUrl, shareUrl } from '../../lib/share.ts'
import { useLatestRequest } from '../../lib/useLatestRequest.ts'
import { warrantyCheckinMessage } from '../../lib/warranty.ts'
import ErrorText from '../ErrorText.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import { warrantyCheckinAnchor } from '../../lib/casePlaces.ts'

type Props = { caseData: Case; warranty: Warranty; onSent: () => void }

function WarrantyCheckin({ caseData, warranty, onSent }: Props) {
  const [data, setData] = useState<WarrantyCheckinData | null>(null)
  const [error, setError] = useState('')
  const startRequest = useLatestRequest()
  const section = useRef<HTMLDivElement>(null)
  const targeted = useLocation().hash === `#${warrantyCheckinAnchor}`
  const loaded = data !== null

  useEffect(() => {
    if (targeted && loaded) {
      section.current?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
    }
  }, [targeted, loaded])

  const load = useCallback(() => {
    const isLatest = startRequest()
    casePageApi
      .warrantyCheckin(caseData.id)
      .then((result) => isLatest() && setData(result))
      .catch((failure) => isLatest() && setError(errorMessage(failure)))
  }, [caseData.id, startRequest])

  useEffect(load, [load])

  async function prepareLink() {
    try {
      const { token } = await casePageApi.progressLink(caseData.id)
      setData((current) => current && { ...current, progressToken: token })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function recordSent() {
    try {
      const result = await casePageApi.recordWarrantyCheckin(caseData.id)
      setData(result)
      setError('')
      onSent()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <div ref={section} id={warrantyCheckinAnchor} className="stack">
      {data?.sentAt ? (
        <p className="muted">已在 {formatNearDate(data.sentAt)} 傳 LINE 邀業主檢查並報修</p>
      ) : (
        data &&
        (data.progressToken ? (
          <a
            className="button button--line button--small"
            href={lineShareUrl(warrantyCheckinMessage(caseData, warranty, shareUrl(data.progressToken)))}
            target="_blank"
            rel="noreferrer"
            onClick={() => void recordSent()}
          >
            傳 LINE 邀業主檢查並報修
          </a>
        ) : (
          <button type="button" className="button button--line button--small" onClick={() => void prepareLink()}>
            準備進度連結
          </button>
        ))
      )}
      <ErrorText message={error} />
    </div>
  )
}

export default WarrantyCheckin

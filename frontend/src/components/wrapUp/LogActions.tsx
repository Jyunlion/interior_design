import { useRef, useState } from 'react'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { randomKey } from '../../lib/randomKey.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import type { LogSite } from '../../lib/wrapUp.ts'
import { recordInLog } from '../../lib/wrapUpLog.ts'
import LogForm from './LogForm.tsx'
import type { RowTools } from './WrapUpRow.tsx'

const thumbsShown = 4

function LogActions({ site, skipKey, tools: { busy, act, settle } }: { site: LogSite; skipKey: string; tools: RowTools }) {
  const [open, setOpen] = useState(false)
  const [key] = useState(randomKey)
  const area = useRef<HTMLDivElement>(null)
  const close = useGuardedClose(area, () => setOpen(false))
  const { caseName, photoIds, log, needsWords } = site
  const photos = [...(needsWords ? (log?.photoIds ?? []) : []), ...photoIds]

  if (open) {
    return (
      <div ref={area}>
        <LogForm site={site} skipKey={skipKey} onSaved={settle} onClose={close} />
      </div>
    )
  }
  return (
    <>
      {photos.length > 0 && (
        <div className="wrap-photos" aria-hidden="true">
          {photos.slice(0, thumbsShown).map((id, index) => (
            <span key={id} className="wrap-photos__thumb">
              <img src={thumbUrl(photoUrl(id))} alt="" loading="lazy" />
              {index === thumbsShown - 1 && photos.length > thumbsShown && <b>＋{photos.length - thumbsShown}</b>}
            </span>
          ))}
        </div>
      )}
      <div className="wrap-row__actions">
        {needsWords ? (
          <button type="button" className="button button--secondary" aria-label={`寫兩句：${caseName}`} onClick={() => setOpen(true)}>
            寫兩句
          </button>
        ) : (
          <button type="button" className="button button--secondary" aria-label={`放進今天的日誌：${caseName}`} disabled={busy} onClick={() => act(() => recordInLog(site, key, '', photoIds))}>
            放進今天的日誌
          </button>
        )}
      </div>
    </>
  )
}

export default LogActions

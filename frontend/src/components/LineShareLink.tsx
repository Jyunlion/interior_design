import { markLinkSent } from '../lib/sentLinks.ts'
import { useNothingUnsaved } from '../lib/unsavedEdits.ts'
import type { Needed } from '../lib/useLoaded.ts'
import { lineShareUrl } from '../lib/share.ts'
import { allLoaded } from '../lib/useWhenLoaded.ts'

type Props = { token?: string; message: string; needs?: Needed[]; className: string; children: string; label?: string; onShared?: () => void }

function LineShareLink({ token, message, needs = [], className, children, label, onShared }: Props) {
  const nothingUnsaved = useNothingUnsaved()
  function handleShared() {
    if (token) {
      markLinkSent(token)
    }
    onShared?.()
  }

  if (allLoaded(needs)) {
    return (
      <a className={className} aria-label={label} href={lineShareUrl(message)} target="_blank" rel="noreferrer" onClick={(event) => nothingUnsaved(event) && handleShared()}>
        {children}
      </a>
    )
  }
  const failed = needs.filter((need) => need.phase === 'failed')
  if (failed.length > 0) {
    return (
      <button type="button" className={className} onClick={() => failed.forEach((need) => need.reload())}>
        沒載入，重試
      </button>
    )
  }
  return (
    <button type="button" className={className} disabled aria-busy="true">
      處理中…
    </button>
  )
}

export default LineShareLink

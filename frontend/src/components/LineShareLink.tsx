import type { Needed } from '../lib/useLoaded.ts'
import { lineShareUrl } from '../lib/share.ts'
import { allLoaded } from '../lib/useWhenLoaded.ts'

type Props = { message: string; needs?: Needed[]; className: string; children: string; onShared?: () => void }

function LineShareLink({ message, needs = [], className, children, onShared }: Props) {
  if (allLoaded(needs)) {
    return (
      <a className={className} href={lineShareUrl(message)} target="_blank" rel="noreferrer" onClick={onShared}>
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

import { useState } from 'react'
import { copyText } from '../lib/share.ts'

function CopyLineId({ lineId, name }: { lineId: string; name: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="button button--secondary button--small"
      aria-label={`${copied ? '已複製' : '複製'}${name}的 LINE ID`}
      onClick={async () => setCopied(await copyText(lineId))}
    >
      {copied ? '已複製' : 'LINE ID'}
    </button>
  )
}

export default CopyLineId

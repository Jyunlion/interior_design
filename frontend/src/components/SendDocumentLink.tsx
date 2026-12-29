import type { LinkState } from '../api/types.ts'
import { sendPhase } from '../lib/linkOpens.ts'
import { messageWithLink } from '../lib/share.ts'
import type { Needed } from '../lib/useLoaded.ts'
import LineShareLink from './LineShareLink.tsx'

type Props = { token: string; message: string; needs?: Needed[]; link: LinkState | undefined; onShared?: () => void }

function SendDocumentLink({ token, message, needs, link, onShared }: Props) {
  const again = ['sent', 'seen'].includes(sendPhase(link))
  return (
    <LineShareLink className={`button ${again ? 'button--secondary' : 'button--line'}`} token={token} message={messageWithLink(message, token)} needs={needs} onShared={onShared}>
      {again ? '再傳一次' : '傳到 LINE'}
    </LineShareLink>
  )
}

export default SendDocumentLink

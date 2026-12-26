import type { MessageStyle } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { exampleMessage, type ExampleKind } from '../../lib/messageExamples.ts'
import { type Audience, trimmed } from '../../lib/messageStyle.ts'
import { inStyle } from '../../lib/keptStyle.ts'

type Props = { style: MessageStyle; audience: Audience; kind: ExampleKind }

function MessagePreview({ style, audience, kind }: Props) {
  const written = trimmed(style)
  const message = inStyle(written, () => exampleMessage(audience, kind, todayInTaipei()))
  const own = kind !== 'general' && written.kinds[kind].own ? written.kinds[kind] : written[audience]
  const from = message.indexOf('，') + 1 + own.opening.length
  const to = message.length - own.closing.length
  return (
    <figure className="message-preview" aria-label="傳出去的樣子">
      <p className="message-preview__bubble">
        <mark>{message.slice(0, from)}</mark>
        {message.slice(from, to)}
        {own.closing && <mark>{own.closing}</mark>}
      </p>
      <figcaption>黃底是你的話。日期、金額和連結照案件資料帶入，不會跑掉。</figcaption>
    </figure>
  )
}

export default MessagePreview

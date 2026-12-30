import { lineShareUrl } from '../../lib/share.ts'

type Props = { about: string; asks?: string; label?: string }

function TellDesigner({ about, asks = '想請您改', label = '有地方要改，用 LINE 跟設計師說' }: Props) {
  return (
    <a className="button button--secondary button--block no-print" href={lineShareUrl(`${about}，${asks}：`)} target="_blank" rel="noreferrer">
      {label}
    </a>
  )
}

export default TellDesigner

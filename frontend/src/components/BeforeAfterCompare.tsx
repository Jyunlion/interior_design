import { type CSSProperties, useState } from 'react'
import { thumbUrl } from '../api/client.ts'
import { screenUrl } from '../lib/photoSizes.ts'
import '../styles/before-after-compare.css'

type Props = { before: string; after: string; space: string }

function BeforeAfterCompare({ before, after, space }: Props) {
  const [at, setAt] = useState(50)
  return (
    <div className="compare" style={{ '--at': `${at}%` } as CSSProperties}>
      <img src={screenUrl(after)} style={{ backgroundImage: `url("${thumbUrl(after)}")` }} alt={`${space}改造後`} loading="lazy" />
      <img className="compare__before" src={screenUrl(before)} alt={`${space}改造前`} loading="lazy" />
      <span className="compare__tag" aria-hidden="true">
        改造前
      </span>
      <span className="compare__tag compare__tag--after" aria-hidden="true">
        改造後
      </span>
      <span className="compare__tape" aria-hidden="true" />
      <input
        type="range"
        min="0"
        max="100"
        value={at}
        aria-label={`左右拖曳，比較${space}改造前後`}
        aria-valuetext={`改造前 ${at}%`}
        onChange={(event) => setAt(Number(event.target.value))}
      />
    </div>
  )
}

export default BeforeAfterCompare

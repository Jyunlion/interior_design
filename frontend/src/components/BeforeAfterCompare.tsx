import { type CSSProperties, useState } from 'react'
import { screenUrl } from '../lib/photoSizes.ts'
import '../styles/before-after-compare.css'
import { thumbUrl } from '../api/fileUrls.ts'

type Props = { before: string; after: string; space: string; tags?: [string, string] }

function BeforeAfterCompare({ before, after, space, tags = ['改造前', '改造後'] }: Props) {
  const [at, setAt] = useState(50)
  const [beforeTag, afterTag] = tags
  return (
    <div className="compare" style={{ '--at': `${at}%` } as CSSProperties}>
      <img src={screenUrl(after)} style={after.startsWith('blob:') ? undefined : { backgroundImage: `url("${thumbUrl(after)}")` }} alt={`${space}${afterTag}`} loading="lazy" />
      <img className="compare__before" src={screenUrl(before)} alt={`${space}${beforeTag}`} loading="lazy" />
      <span className="compare__tag" aria-hidden="true">
        {beforeTag}
      </span>
      <span className="compare__tag compare__tag--after" aria-hidden="true">
        {afterTag}
      </span>
      <span className="compare__tape" aria-hidden="true" />
      <input
        type="range"
        min="0"
        max="100"
        value={at}
        aria-label={`左右拖曳，比較${space}${beforeTag === '改造前' ? '改造前後' : `${beforeTag}和${afterTag}`}`}
        aria-valuetext={`${beforeTag} ${at}%`}
        onChange={(event) => setAt(Number(event.target.value))}
      />
    </div>
  )
}

export default BeforeAfterCompare

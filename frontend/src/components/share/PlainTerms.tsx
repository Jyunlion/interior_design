import { plainTerms } from '../../lib/plainTerms.ts'
import '../../styles/plain-terms.css'

function PlainTerms({ texts }: { texts: string[] }) {
  const found = plainTerms(texts)
  if (found.length === 0) {
    return null
  }
  return (
    <details className="help-fold plain-terms">
      <summary>名詞說明：{found.map(({ term }) => term).join('、')}</summary>
      <dl>
        {found.map(({ term, meaning }) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{meaning}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

export default PlainTerms

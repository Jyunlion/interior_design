import { plainTerms } from '../../lib/plainTerms.ts'
import '../../styles/plain-terms.css'

function PlainTerms({ texts }: { texts: string[] }) {
  const found = plainTerms(texts)
  if (found.length === 0) {
    return null
  }
  const names = found.map(({ term }) => term)
  return (
    <details className="help-fold plain-terms">
      <summary>名詞說明：{names.slice(0, 3).join('、')}{names.length > 3 && ` 等 ${names.length} 個`}</summary>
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

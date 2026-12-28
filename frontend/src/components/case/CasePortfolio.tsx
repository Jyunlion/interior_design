import { Link } from 'react-router'
import type { PortfolioSource } from '../../api/types.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { request } from '../../api/request.ts'

function CasePortfolio({ caseId }: { caseId: number }) {
  const { value: source } = useLoaded(`case-portfolio:${caseId}`, () => request<PortfolioSource>('GET', `/cases/${caseId}/portfolio-source`))
  if (!source || (source.works.length === 0 && !(source.worth && source.consent.state === 'agreed'))) {
    return null
  }
  return (
    <section className="card stack" aria-labelledby="case-portfolio-title">
      <h2 id="case-portfolio-title" className="section-title">
        作品集
      </h2>
      {source.works.map(({ id, title, visible }) => (
        <Link key={id} to={`/catalog/portfolio/${id}`}>
          {title}
          {visible ? '（公開中）' : '（沒有公開）'}
        </Link>
      ))}
      {source.works.length === 0 && (
        <>
          <p className="muted">業主同意公開照片，已先挑好 {source.suggested.length} 張。</p>
          <Link className="button button--secondary" to={`/catalog/portfolio/new?case=${caseId}`}>
            放進作品集
          </Link>
        </>
      )}
    </section>
  )
}

export default CasePortfolio

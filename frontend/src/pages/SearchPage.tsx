import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { SearchGroup, SearchHit, SearchResults } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { type AppFeature, findFeatures } from '../lib/appFeatures.ts'
import { formatMoney } from '../lib/format.ts'
import { highlightParts, searchHitPath, searchHitStatus, searchKindLabels } from '../lib/search.ts'

const searchDelayMs = 300

function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  return (
    <>
      {highlightParts(text, terms).map((part, index) => (part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>))}
    </>
  )
}

function hitMeta(group: SearchGroup, hit: SearchHit): string {
  if (group.kind === 'crew' || group.kind === 'case' || group.kind === 'material') {
    return ''
  }
  if (group.kind === 'site_log') {
    return hit.caseName
  }
  if (group.kind === 'expense') {
    return [hit.caseName, hit.date, formatMoney(hit.amount)].filter(Boolean).join('・')
  }
  if (group.kind === 'deposit' || group.kind === 'design_agreement' || (group.kind === 'construction_contract' && hit.amount > 0)) {
    return [hit.caseName, hit.date, formatMoney(hit.amount), searchHitStatus(group.kind, hit)].filter(Boolean).join('・')
  }
  if (group.kind === 'crew_request' || group.kind === 'crew_issue' || group.kind === 'appointment') {
    return [hit.caseName, hit.date, searchHitStatus(group.kind, hit)].filter(Boolean).join('・')
  }
  if (group.kind === 'construction_contract' || group.kind === 'quote_item' || group.kind === 'selection' || group.kind === 'measurement' || group.kind === 'need' || group.kind === 'outlet' || group.kind === 'cabinet' || group.kind === 'surface') {
    return [hit.caseName, searchHitStatus(group.kind, hit)].filter(Boolean).join('・')
  }
  return [hit.caseName, hit.date].filter(Boolean).join('・')
}

function hitTitle(group: SearchGroup, hit: SearchHit): string {
  if (hit.title) {
    return hit.title
  }
  return searchKindLabels[group.kind]
}

function SearchGroupList({ group, terms }: { group: SearchGroup; terms: string[] }) {
  const label = searchKindLabels[group.kind]
  return (
    <section className="stack" aria-label={label}>
      <h2 className="section-title">
        {label} <span className="muted">{group.more ? `前 ${group.hits.length} 筆` : `${group.hits.length} 筆`}</span>
      </h2>
      <ul className="group search-hits">
        {group.hits.map((hit) => {
          const meta = hitMeta(group, hit)
          return (
            <li key={hit.id}>
              <Link className="group__link" to={searchHitPath(group.kind, hit)}>
                <span className="group__main">
                  <span className="group__title">
                    <Highlighted text={hitTitle(group, hit)} terms={terms} />
                    {hit.archived && <span className="badge search-hits__badge">已封存</span>}
                  </span>
                  {hit.snippet && (
                    <span className="search-hits__snippet">
                      <Highlighted text={hit.snippet} terms={terms} />
                    </span>
                  )}
                  {meta && (
                    <span className="muted">
                      <Highlighted text={meta} terms={terms} />
                    </span>
                  )}
                </span>
                <span className="chevron" aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      {group.more && <p className="hint">只列出最近 {group.hits.length} 筆，加上更多關鍵字可以縮小範圍。</p>}
    </section>
  )
}

function FeatureLinks({ features }: { features: AppFeature[] }) {
  return (
    <section className="stack" aria-label="功能">
      <h2 className="section-title">功能</h2>
      <ul className="group search-features">
        {features.map(({ name, to }) => (
          <li key={to}>
            <Link className="group__link" to={to}>
              <span className="group__title">{name}</span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

type Answer = { query: string; results: SearchResults | null; error: string }

function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [answer, setAnswer] = useState<Answer | null>(null)
  const latest = useRef('')
  const trimmed = query.trim()

  const rememberQuery = useEffectEvent((searched: string) => {
    if (searchParams.get('q') !== searched) {
      setSearchParams({ q: searched }, { replace: true })
    }
  })

  useEffect(() => {
    latest.current = trimmed
    if (!trimmed) {
      return
    }
    const timer = window.setTimeout(() => {
      rememberQuery(trimmed)
      api
        .search(trimmed)
        .then((found) => {
          if (latest.current === trimmed) {
            setAnswer({ query: trimmed, results: found, error: '' })
          }
        })
        .catch((failure) => {
          if (latest.current === trimmed) {
            setAnswer((previous) => ({ query: trimmed, results: previous?.results ?? null, error: errorMessage(failure) }))
          }
        })
    }, searchDelayMs)
    return () => window.clearTimeout(timer)
  }, [trimmed])

  const loading = trimmed !== '' && answer?.query !== trimmed
  const results = trimmed ? answer?.results ?? null : null
  const error = trimmed && answer?.query === trimmed ? answer.error : ''

  function clear() {
    setQuery('')
    setSearchParams({}, { replace: true })
  }

  const synonyms = results?.synonyms ?? []
  const features = findFeatures(trimmed)
  const terms = [...(results?.terms ?? []), ...synonyms]
  return (
    <main className="page page--with-bar">
      <PageHeader title="搜尋" backTo="/" />
      <div className="search-box">
        <input
          className="input"
          type="search"
          enterKeyHint="search"
          aria-label="搜尋所有紀錄"
          placeholder="例如：浴室 漏水"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button type="button" className="button button--quiet button--small" onClick={clear}>
            清除
          </button>
        )}
      </div>
      <ErrorText message={error} />
      {trimmed && synonyms.length > 0 && <p className="hint">也找了：{synonyms.join('、')}</p>}
      {!trimmed && <p className="hint">用空白分開多個關鍵字，例如「王公館 浴室」或「林小姐 天花」。</p>}
      {features.length > 0 && <FeatureLinks features={features} />}
      {trimmed && loading && !results && (
        <p className="muted" role="status">
          搜尋中…
        </p>
      )}
      {trimmed && results && results.groups.length === 0 && !loading && <p className="empty">{features.length > 0 ? '其他紀錄裡沒有' : '找不到符合'}「{trimmed}」{features.length > 0 ? '' : '的紀錄'}。</p>}
      {trimmed && results?.groups.map((group) => <SearchGroupList key={group.kind} group={group} terms={terms} />)}
      <AppNav />
    </main>
  )
}

export default SearchPage

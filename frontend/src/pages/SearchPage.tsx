import { type KeyboardEvent, type MouseEvent, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { searchAnswers } from '../api/searchAnswers.ts'
import type { SearchAnswer, SearchGroup, SearchHit, SearchResults } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ChooseCaseSheet from '../components/ChooseCaseSheet.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import AnswerList from '../components/search/AnswerList.tsx'
import SampleCaseButton from '../components/SampleCaseButton.tsx'
import RecentList from '../components/search/RecentList.tsx'
import { type AppFeature, type CaseFeature, caseFeaturePath, findCaseFeatures, findFeatures } from '../lib/appFeatures.ts'
import { telHref } from '../lib/contactLinks.ts'
import { formatMoney } from '../lib/format.ts'
import { isComposing } from '../lib/keyPress.ts'
import { searchField } from '../lib/openSearch.ts'
import { rememberSearch } from '../lib/recents.ts'
import { highlightParts, offersSample, searchHitPath, searchHitStatus, searchKindLabels } from '../lib/search.ts'
import { halfTyped } from '../lib/searchAnswers.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/search.css'
import { casesApi } from '../api/cases.ts'
import { errorMessage } from '../api/request.ts'

const searchDelayMs = 150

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
  if (group.kind === 'construction_contract' || group.kind === 'quote_item' || group.kind === 'selection' || group.kind === 'measurement' || group.kind === 'need' || group.kind === 'outlet' || group.kind === 'cabinet' || group.kind === 'light' || group.kind === 'door' || group.kind === 'aircon' || group.kind === 'surface') {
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
            <li key={hit.id} className={hit.phone ? 'crew-row' : undefined}>
              <Link className="group__link" to={searchHitPath(group.kind, hit)}>
                <span className="group__main">
                  <span className="group__title">
                    <Highlighted text={hitTitle(group, hit)} terms={terms} />
                    {(hit.archived || hit.finished) && <span className="badge search-hits__badge">{hit.archived ? '已封存' : '已完工'}</span>}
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
                {!hit.phone && (
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                )}
              </Link>
              {hit.phone && (
                <span className="crew-row__actions">
                  <a className="button button--secondary button--small" href={telHref(hit.phone)} data-call={group.kind === 'crew' ? `contact:${hit.id}` : undefined} aria-label={`撥打給${hitTitle(group, hit)}`}>
                    撥打
                  </a>
                </span>
              )}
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

function CaseFeatureLinks({ features }: { features: CaseFeature[] }) {
  const [chosen, setChosen] = useState<CaseFeature | null>(null)
  const navigate = useNavigate()
  return (
    <section className="stack" aria-label="案件裡的功能">
      <h2 className="section-title">案件裡的功能</h2>
      <ul className="group search-features">
        {features.map((feature) => (
          <li key={feature.path}>
            <button type="button" className="group__link" onClick={() => setChosen(feature)}>
              <span className="group__main">
                <span className="group__title">{feature.name}</span>
                <span className="muted">先選哪一案</span>
              </span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
      {chosen && <ChooseCaseSheet title={`${chosen.name}：哪一案`} onChoose={(caseId) => navigate(caseFeaturePath(caseId, chosen))} onClose={() => setChosen(null)} />}
    </section>
  )
}

type Found = { query: string; results: SearchResults | null; answers: SearchAnswer[]; error: string }

const firstResult = '.search-results .group__link'

function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [startsEmpty] = useState(query === '')
  const wide = useWideScreen()
  const [found, setFound] = useState<Found | null>(null)
  const latest = useRef('')
  const openWhenFound = useRef(false)
  const results = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const trimmed = query.trim()
  const ready = trimmed !== '' && !halfTyped(trimmed)

  const rememberQuery = useEffectEvent((searched: string) => {
    if (searchParams.get('q') !== searched) {
      setSearchParams({ q: searched }, { replace: true })
    }
  })

  useEffect(() => {
    latest.current = trimmed
    openWhenFound.current = false
    if (!ready) {
      return
    }
    const timer = window.setTimeout(() => {
      rememberQuery(trimmed)
      const answered = searchAnswers(trimmed).then(
        ({ answers }) => answers,
        () => [],
      )
      Promise.all([casesApi.search(trimmed), answered])
        .then(([matches, answers]) => {
          if (latest.current === trimmed) {
            setFound({ query: trimmed, results: matches, answers, error: '' })
          }
        })
        .catch((failure) => {
          if (latest.current === trimmed) {
            setFound({ query: trimmed, results: null, answers: [], error: errorMessage(failure) })
          }
        })
    }, searchDelayMs)
    return () => window.clearTimeout(timer)
  }, [trimmed, ready])

  const openFirst = () => results.current?.querySelector<HTMLElement>(firstResult)?.click()

  useEffect(() => {
    if (openWhenFound.current && found?.query === latest.current && !found.error) {
      openWhenFound.current = false
      openFirst()
    }
  }, [found])

  const shown = trimmed ? found : null
  const loading = ready && found?.query !== trimmed
  const error = shown?.query === trimmed ? shown.error : ''

  function clear() {
    setQuery('')
    setFound(null)
    setSearchParams({}, { replace: true })
    field.current?.focus()
  }

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (isComposing(event.nativeEvent) || event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    if (event.key === 'Enter' && event.target === field.current && trimmed) {
      event.preventDefault()
      if (loading) {
        openWhenFound.current = true
      } else if (ready) {
        openFirst()
      }
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return
    }
    const stops = [field.current, ...(results.current?.querySelectorAll<HTMLElement>(firstResult) ?? [])]
    const at = stops.findIndex((stop) => stop === event.target)
    const next = at < 0 ? null : stops[at + (event.key === 'ArrowDown' ? 1 : -1)]
    if (next) {
      event.preventDefault()
      next.focus()
    }
  }

  function rememberOpened(event: MouseEvent<HTMLDivElement>) {
    if (shown && event.target instanceof Element && event.target.closest('a, .search-features button')) {
      rememberSearch(shown.query)
    }
  }

  const groups = shown?.results?.groups ?? []
  const synonyms = shown?.results?.synonyms ?? []
  const answers = shown?.answers ?? []
  const features = findFeatures(shown?.query ?? trimmed)
  const sampleOffered = shown?.results ? offersSample(shown.query, groups) : false
  const inCase = findCaseFeatures(shown?.query ?? trimmed)
  const nearby = features.length + inCase.length > 0 || sampleOffered
  const caseLinks = inCase.length > 0 && !loading && <CaseFeatureLinks features={inCase} />
  const terms = [...(shown?.results?.terms ?? []), ...synonyms]
  return (
    <main className="page page--with-bar" onKeyDown={move}>
      <PageHeader title="搜尋" backTo="/" />
      <div className="search-box">
        <input
          ref={field}
          id={searchField}
          className="input"
          type="search"
          enterKeyHint="search"
          aria-label="搜尋所有紀錄"
          placeholder="例如：王公館 主臥"
          autoComplete="off"
          autoFocus={startsEmpty || wide}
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
      <div ref={results} className="search-results" onClickCapture={rememberOpened}>
        {!trimmed && <RecentList onSearch={setQuery} />}
        {!trimmed && <p className="hint">用空白分開：案名或業主，加上想知道的，例如「王公館 主臥」「林小姐 水電」「王公館 請款」。</p>}
        {answers.length > 0 && <AnswerList key={shown?.query} answers={answers} />}
        {trimmed && synonyms.length > 0 && <p className="hint">也找了：{synonyms.join('、')}</p>}
        {features.length > 0 && <FeatureLinks features={features} />}
        {sampleOffered && <SampleCaseButton />}
        {loading && !found?.results && (
          <p className="muted" role="status">
            搜尋中…
          </p>
        )}
        {groups.length === 0 && caseLinks}
        {shown?.results && groups.length === 0 && answers.length === 0 && (
          <p className="empty">
            {nearby ? '其他紀錄裡沒有' : '找不到符合'}「{shown.query}」{nearby ? '' : '的紀錄'}。
          </p>
        )}
        {groups.map((group) => (
          <SearchGroupList key={group.kind} group={group} terms={terms} />
        ))}
        {groups.length > 0 && caseLinks}
      </div>
      <AppNav />
    </main>
  )
}

export default SearchPage

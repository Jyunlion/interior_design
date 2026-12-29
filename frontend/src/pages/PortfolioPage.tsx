import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { portfolioApi, portfolioPhotoUrl } from '../api/portfolio.ts'
import type { Portfolio, PortfolioWork } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LibrarySwitch from '../components/LibrarySwitch.tsx'
import EmptySketch from '../components/EmptySketch.tsx'
import SketchTiles, { type SketchTile } from '../components/SketchTiles.tsx'
import PageHeader from '../components/PageHeader.tsx'
import SendPortfolio from '../components/portfolio/SendPortfolio.tsx'
import { movedIds } from '../lib/beforeAfter.ts'
import { seenText, workFacts, workStatus } from '../lib/portfolio.ts'
import { newWorkPath, workPath } from '../lib/portfolioPlaces.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/inspirations.css'
import '../styles/library-bar.css'
import '../styles/portfolio.css'
import { thumbUrl } from '../api/fileUrls.ts'
import { errorMessage } from '../api/request.ts'

function WorkCard({ work }: { work: PortfolioWork }) {
  const status = workStatus(work)
  return (
    <Link className="work-card" to={workPath(work.id)}>
      <img src={thumbUrl(portfolioPhotoUrl(work.coverPhotoId))} alt="" loading="lazy" />
      <strong>{work.title}</strong>
      {work.visible ? <span className="muted">{workFacts({ ...work, district: '' }).join('、')}</span> : <span className={`badge badge--${status.badge}`}>{status.text}</span>}
    </Link>
  )
}

function Sends({ portfolio: { link, sends }, onOpen }: { portfolio: Portfolio; onOpen: (intakeId: number) => void }) {
  const rows = [...sends.map((send) => ({ ...send, intakeId: send.intakeId ?? 0, name: send.name || '未命名的新客' })), ...(link ? [{ ...link, intakeId: 0, name: '不指定人的連結' }] : [])]
  if (rows.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label="傳出去的連結">
      <h2 className="section-title">傳出去的連結</h2>
      <ul className="group">
        {rows.map((row) => (
          <li key={row.id} className="group__item">
            <button type="button" className="portfolio-send" onClick={() => onOpen(row.intakeId)}>
              <strong>{row.name}</strong>
              <span className="muted">{seenText(row)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const sampleTiles: SketchTile[] = [
  { fill: 'linear-gradient(#efe7d8 0 60%, #c89f72 60%)', name: '暖木色的家', detail: '28 坪・老屋翻新' },
  { fill: 'linear-gradient(#dfe1df 0 55%, #3d4443 55%)', name: '灰階小宅', detail: '15 坪・新成屋' },
]

function PortfolioPage() {
  const portfolio = useLoaded('portfolio', portfolioApi.get)
  const state = useLocation().state as { notice?: string; fromHere?: boolean } | null
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const sendingTo = params.get('send')
  const [notice, setNotice] = useState(state?.notice ?? '')
  const [ordering, setOrdering] = useState(false)
  const wide = useWideScreen()
  const [error, setError] = useState('')
  const works = portfolio.value?.works ?? []
  const limit = portfolio.value?.limit ?? 0
  const sends = (portfolio.value?.sends.length ?? 0) + (portfolio.value?.link ? 1 : 0)
  const shown = works.filter(({ visible }) => visible).length

  const openSending = (to: number | 'new') => void navigate({ search: `?send=${to}` }, { state: { fromHere: true } })

  function closeSending() {
    if (state?.fromHere) {
      navigate(-1)
    } else {
      setParams({}, { replace: true })
    }
  }

  async function move(id: number, by: -1 | 1) {
    if (!portfolio.value) {
      return
    }
    const order = movedIds(
      works.map((work) => work.id),
      id,
      by,
    )
    const before = portfolio.value
    portfolio.set({ ...before, works: order.flatMap((workId) => works.find((work) => work.id === workId) ?? []) })
    setError('')
    try {
      await portfolioApi.order(order)
    } catch (failure) {
      portfolio.set(before)
      setError(errorMessage(failure))
    }
  }

  const add = (
    <Link className={`button ${shown > 0 ? 'button--quiet button--small' : 'button--primary'}`} to={newWorkPath}>
      ＋ 新作品
    </Link>
  )

  const mainAction =
    shown > 0 ? (
      <button type="button" className={`button button--primary${wide ? ' button--small' : ''}`} onClick={() => openSending('new')}>
        傳作品集
      </button>
    ) : (
      works.length < limit && add
    )

  return (
    <main className="page page--with-bar page--wide inspirations">
      <PageHeader title="作品集" />
      <LibrarySwitch />
      {portfolio.phase === 'loading' && <p className="muted">載入中…</p>}
      <ErrorText message={portfolio.error || error} />
      <div className={`portfolio-list${sends > 0 ? ' portfolio-list--sent' : ''}`}>
        {works.length > 0 && (
          <div className="portfolio-list__works">
            <div className="inspirations__count">
              <span className="muted" role="status">
                {notice || (works.length >= limit ? `已滿 ${limit} 個作品` : `${shown} 個公開中`)}
              </span>
              <span>
                {works.length > 1 && (
                  <button
                    type="button"
                    className="button button--quiet button--small"
                    aria-pressed={ordering}
                    onClick={() => {
                      setNotice('')
                      setOrdering(!ordering)
                    }}
                  >
                    {ordering ? '排好了' : '排順序'}
                  </button>
                )}
                {!ordering && shown > 0 && works.length < limit && add}
                {!ordering && wide && mainAction}
              </span>
            </div>
            <ul className="work-cards" aria-label="作品">
              {works.map((work, index) => (
                <li key={work.id}>
                  <WorkCard work={work} />
                  {ordering && (
                    <span className="work-cards__order">
                      <button type="button" className="button button--secondary button--small" aria-label={`「${work.title}」往前`} disabled={index === 0} onClick={() => void move(work.id, -1)}>
                        ‹ 往前
                      </button>
                      <button type="button" className="button button--secondary button--small" aria-label={`「${work.title}」往後`} disabled={index === works.length - 1} onClick={() => void move(work.id, 1)}>
                        往後 ›
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {portfolio.value && works.length === 0 && <EmptySketch title="還沒有作品" action={add}><SketchTiles tiles={sampleTiles} /></EmptySketch>}
        {portfolio.value && <Sends portfolio={portfolio.value} onOpen={openSending} />}
      </div>
      {!wide && works.length > 0 && !ordering && mainAction && <div className="library-bar">{mainAction}</div>}
      <AppNav />
      {sendingTo !== null && <SendPortfolio key={sendingTo} to={sendingTo === 'new' ? undefined : Number(sendingTo)} onSent={portfolio.reload} onClose={closeSending} />}
    </main>
  )
}

export default PortfolioPage

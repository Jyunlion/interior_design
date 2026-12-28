import { useLayoutEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { sharePortfolioPhotoUrl } from '../../api/portfolio.ts'
import type { PortfolioShare, SharedPortfolioWork } from '../../api/types.ts'
import { usePageTitle } from '../../lib/pageTitle.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { comparedPhotos, openingPhoto } from '../../lib/portfolio.ts'
import WorkSpread, { WorkFacts } from '../portfolio/WorkSpread.tsx'
import StudioFooter from '../StudioFooter.tsx'
import ShareTopBar from './ShareTopBar.tsx'
import '../../styles/proposal-hero.css'
import '../../styles/portfolio-share.css'
import { thumbUrl } from '../../api/fileUrls.ts'

const workAnchor = (id: number) => `work-${id}`
const workLink = (id: number) => `?w=${id}`

type Photos = { photoSrc: (id: number) => string }

function Photo({ url, eager = false }: { url: string; eager?: boolean }) {
  return <img src={screenUrl(url)} alt="" loading={eager ? undefined : 'lazy'} fetchPriority={eager ? 'high' : undefined} style={{ backgroundImage: `url("${thumbUrl(url)}")` }} />
}

function WorkTeaser({ work, photoId, photoSrc }: Photos & { work: SharedPortfolioWork; photoId: number }) {
  return (
    <li id={workAnchor(work.id)} className="work-teaser">
      <Link to={workLink(work.id)}>
        <Photo url={photoSrc(photoId)} />
        <div className="work-teaser__plate">
          <h2>{work.title}</h2>
          <WorkFacts work={work} />
          {comparedPhotos(work).length > 0 && <p className="work-teaser__compare">有施工前後對照</p>}
        </div>
      </Link>
    </li>
  )
}

function NextStep({ view: { studio, intakeToken } }: { view: PortfolioShare }) {
  if (!intakeToken && !studio?.phone) {
    return null
  }
  return (
    <section className="portfolio-next" aria-label="下一步">
      <h2>想聊聊您的家？</h2>
      {intakeToken ? (
        <>
          <p>填一下坪數、屋況和喜歡的感覺，{studio?.name || '設計師'}會再跟您約時間。</p>
          <Link className="button button--primary button--block" to={`/s/${intakeToken}`}>
            填我家的需求
          </Link>
        </>
      ) : (
        <a className="button button--primary button--block" href={`tel:${studio?.phone.replace(/[^\d+]/g, '')}`}>
          打電話給{studio?.name || '設計師'}
        </a>
      )}
    </section>
  )
}

function Contents({ view, photoSrc }: Photos & { view: PortfolioShare }) {
  const { works, studio, logo } = view
  const [first] = works
  return (
    <>
      <header className="proposal-hero">
        <ShareTopBar logo={logo} studioName="" namesStudio />
        <div className="proposal-hero__photo work-spread__cover">
          <Photo url={photoSrc(first.coverPhotoId)} eager />
        </div>
        <div className="proposal-hero__plate">
          <h1>{studio?.name || '作品集'}</h1>
          <p className="work-facts">
            {studio?.name && <span>作品集</span>}
            <span>{works.length} 個完工作品</span>
          </p>
        </div>
      </header>
      <ul className="work-teasers" aria-label="作品">
        {works.map((work) => (
          <WorkTeaser key={work.id} work={work} photoId={work === first ? openingPhoto(work) : work.coverPhotoId} photoSrc={photoSrc} />
        ))}
      </ul>
    </>
  )
}

function OneWork({ view, work, photoSrc }: Photos & { view: PortfolioShare; work: SharedPortfolioWork }) {
  const { works, studio, logo } = view
  const next = works[(works.indexOf(work) + 1) % works.length]
  return (
    <>
      <WorkSpread key={work.id} work={work} photoSrc={photoSrc} top={<ShareTopBar logo={logo} studioName={studio?.name} namesStudio />} />
      {next !== work && (
        <nav className="work-turn" aria-label="其他作品">
          <Link className="work-turn__next" to={workLink(next.id)} replace>
            <img src={thumbUrl(photoSrc(next.coverPhotoId))} alt="" loading="lazy" />
            <span>
              <small>下一個作品</small>
              <strong>{next.title}</strong>
            </span>
          </Link>
          <Link className="button button--secondary button--block" to="?" replace>
            看全部 {works.length} 個作品
          </Link>
        </nav>
      )}
    </>
  )
}

function PortfolioView({ token, view }: { token: string; view: PortfolioShare }) {
  const [params] = useSearchParams()
  const { works, studio } = view
  const opened = works.length === 1 ? works[0] : works.find(({ id }) => id === Number(params.get('w')))
  const openedId = opened?.id ?? 0
  const left = useRef(0)
  const photoSrc = (id: number) => sharePortfolioPhotoUrl(token, id)
  usePageTitle([opened?.title ?? '作品集', studio?.name].filter(Boolean).join('｜'))

  useLayoutEffect(() => {
    if (openedId === left.current) {
      return
    }
    const teaser = openedId ? null : document.getElementById(workAnchor(left.current))
    left.current = openedId
    if (teaser) {
      teaser.scrollIntoView?.({ block: 'center' })
    } else {
      window.scrollTo(0, 0)
    }
  }, [openedId])

  return (
    <main className="page share-page portfolio-share">
      {opened ? (
        <OneWork view={view} work={opened} photoSrc={photoSrc} />
      ) : works.length > 0 ? (
        <Contents view={view} photoSrc={photoSrc} />
      ) : (
        <header className="doc-header">
          <ShareTopBar logo={view.logo} studioName={studio?.name} />
          <h1>作品集</h1>
          <p className="muted">作品正在整理，請直接跟設計師聯絡。</p>
        </header>
      )}
      <NextStep view={view} />
      {studio && <StudioFooter studio={studio} />}
    </main>
  )
}

export default PortfolioView

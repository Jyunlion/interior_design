import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { intakeApi } from '../../api/intakes.ts'
import { portfolioApi, portfolioPhotoUrl } from '../../api/portfolio.ts'
import type { ClientIntake, Portfolio, PortfolioLink, PortfolioWork } from '../../api/types.ts'
import { intakeTitle } from '../../lib/clientIntakes.ts'
import { portfolioMessage, seenText, sentText } from '../../lib/portfolio.ts'
import { portfolioPath } from '../../lib/portfolioPlaces.ts'
import { useGuardedClose, useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import '../../styles/portfolio.css'
import { thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'

type Receiver = 'new' | 'everyone' | number

type Props = {
  to?: number
  onSent: () => void
  onClose: () => void
}

type Loaded = { portfolio: Portfolio; prospects: ClientIntake[] }

async function loadSending(): Promise<Loaded> {
  const [portfolio, intakes] = await Promise.all([portfolioApi.get(), intakeApi.list()])
  return { portfolio, prospects: intakes.filter(({ status }) => status === 'waiting' || status === 'submitted') }
}

function WorkChoices({ works, left, onChange }: { works: PortfolioWork[]; left: number[]; onChange: (left: number[]) => void }) {
  const [open, setOpen] = useState(left.length > 0)
  if (!open) {
    return (
      <div className="send-works__all">
        <span>全部 {works.length} 個作品</span>
        {works.length > 1 && (
          <button type="button" className="button button--quiet button--small" onClick={() => setOpen(true)}>
            挑作品
          </button>
        )}
      </div>
    )
  }
  return (
    <ul className="send-works" aria-label="要傳的作品">
      {works.map(({ id, title, coverPhotoId }) => {
        const kept = !left.includes(id)
        return (
          <li key={id}>
            <button type="button" className="send-works__work" aria-pressed={kept} onClick={() => onChange(kept ? [...left, id] : left.filter((other) => other !== id))}>
              <img src={thumbUrl(portfolioPhotoUrl(coverPhotoId))} alt="" loading="lazy" />
              <span>{title}</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function CloseLink({ link, onReset, onClosed }: { link: PortfolioLink; onReset?: () => Promise<void>; onClosed: () => Promise<void> }) {
  const [asking, setAsking] = useState<'' | 'reset' | 'close'>('')
  const [error, setError] = useState('')
  const act = asking === 'reset' && onReset ? onReset : onClosed
  if (!asking) {
    return (
      <div className="button-row">
        {onReset && (
          <button type="button" className="button button--quiet button--small" onClick={() => setAsking('reset')}>
            換新連結
          </button>
        )}
        <button type="button" className="button button--danger-text button--small" onClick={() => setAsking('close')}>
          停用連結
        </button>
      </div>
    )
  }
  return (
    <div className="notice notice--warning stack" role="alertdialog" aria-label={asking === 'reset' ? '換新連結' : '停用連結'}>
      <p>{link.name ? `傳給${link.name}的連結會打不開。` : '之前傳出去的連結都會打不開。'}</p>
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={() => setAsking('')}>
          取消
        </button>
        <button
          type="button"
          className="button button--danger button--small"
          onClick={() =>
            void act()
              .then(() => setAsking(''))
              .catch((failure) => setError(errorMessage(failure)))
          }
        >
          {asking === 'reset' ? '確定換新' : '確定停用'}
        </button>
      </div>
    </div>
  )
}

function SendForm({ portfolio, prospects, to, onSent }: Loaded & Pick<Props, 'to' | 'onSent'>) {
  const works = portfolio.works.filter(({ visible }) => visible)
  const linkFor = (receiver: Receiver) => (typeof receiver === 'number' ? portfolio.sends.find(({ intakeId }) => intakeId === receiver) : receiver === 'everyone' ? (portfolio.link ?? undefined) : undefined)
  const leftOut = (link?: PortfolioLink) => (link && link.workIds.length > 0 ? works.filter(({ id }) => !link.workIds.includes(id)).map(({ id }) => id) : [])
  const [receiver, setReceiver] = useState<Receiver>(to === 0 ? 'everyone' : (to ?? 'new'))
  const [name, setName] = useState('')
  const [left, setLeft] = useState(() => leftOut(linkFor(to ?? 0)))
  const [link, setLink] = useState<PortfolioLink | null>(to === 0 ? portfolio.link : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { form, submit } = useKeepTyping({ value: link ? '' : name, what: '新客的稱呼', save: send })

  function choose(next: Receiver) {
    setReceiver(next)
    setLeft(leftOut(linkFor(next)))
    setLink(next === 'everyone' ? portfolio.link : null)
    setError('')
  }

  async function send(): Promise<boolean> {
    const picked = works.filter(({ id }) => !left.includes(id)).map(({ id }) => id)
    if (receiver !== 'everyone' && picked.length === 0) {
      setError('請至少留一個作品')
      return false
    }
    setBusy(true)
    setError('')
    try {
      setLink(receiver === 'everyone' ? await portfolioApi.link() : await portfolioApi.send({ intakeId: receiver === 'new' ? 0 : receiver, label: receiver === 'new' ? name.trim() : '', workIds: left.length > 0 ? picked : [] }))
      onSent()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function closeLink() {
    await (receiver === 'everyone' ? portfolioApi.disableLink() : portfolioApi.disableSend(link?.id ?? 0))
    setLink(null)
    onSent()
  }

  async function resetLink() {
    setLink(await portfolioApi.resetLink())
    onSent()
  }

  if (works.length === 0) {
    return (
      <>
        <p className="empty">還沒有公開中的作品。</p>
        <Link className="button button--secondary button--block" to={portfolioPath}>
          去做作品集
        </Link>
      </>
    )
  }
  const existing = linkFor(receiver)
  const sentBefore = receiver !== 'everyone' && existing !== undefined
  const intakeWaits = receiver === 'new' || prospects.some(({ id, status }) => id === receiver && status === 'waiting')
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit}>
      <div className="chip-row" role="group" aria-label="傳給誰">
        <button type="button" className={`chip-link${receiver === 'new' ? ' chip-link--active' : ''}`} aria-pressed={receiver === 'new'} onClick={() => choose('new')}>
          新客
        </button>
        {prospects.map((intake) => (
          <button key={intake.id} type="button" className={`chip-link${receiver === intake.id ? ' chip-link--active' : ''}`} aria-pressed={receiver === intake.id} onClick={() => choose(intake.id)}>
            {intakeTitle(intake)}
          </button>
        ))}
        <button type="button" className={`chip-link${receiver === 'everyone' ? ' chip-link--active' : ''}`} aria-pressed={receiver === 'everyone'} onClick={() => choose('everyone')}>
          不指定人
        </button>
      </div>
      {!link && receiver === 'new' && (
        <label className="field">
          <span>稱呼</span>
          <input className="input" value={name} maxLength={40} placeholder="例：張小姐" onChange={(e) => setName(e.target.value)} />
        </label>
      )}
      {!link && receiver !== 'everyone' && <WorkChoices key={receiver} works={works} left={left} onChange={setLeft} />}
      {existing && <p className="send-portfolio__seen">{sentBefore ? sentText(existing) : seenText(existing)}</p>}
      <ErrorText message={error} />
      {link ? (
        <ShareActions
          key={link.token}
          token={link.token}
          tracked={false}
          title={link.name ? `傳給${link.name}` : '這條連結誰都能看'}
          message={portfolioMessage(link.name ?? '', receiver !== 'everyone' && intakeWaits, sentBefore)}
          previewLabel="預覽對方畫面"
          after={<CloseLink link={link} onReset={receiver === 'everyone' ? resetLink : undefined} onClosed={closeLink} />}
        />
      ) : (
        <button type="submit" className="button button--primary button--block" disabled={busy}>
          {busy ? '準備中…' : '準備連結'}
        </button>
      )}
    </form>
  )
}

function SendPortfolio({ to, onSent, onClose }: Props) {
  const loaded = useLoaded('send-portfolio', loadSending)
  const box = useRef<HTMLDivElement>(null)
  const close = useGuardedClose(box, onClose)
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: () => close() })
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉傳作品集" onClick={() => close()} />
      <div ref={box} className="sheet sheet--short send-portfolio" role="dialog" aria-modal="true" aria-label="傳作品集">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">傳作品集</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={() => close()}>
            關閉
          </button>
        </div>
        {loaded.phase === 'loading' && <p className="muted">載入中…</p>}
        <ErrorText message={loaded.error} />
        {loaded.value && <SendForm {...loaded.value} to={to} onSent={onSent} />}
      </div>
    </>
  )
}

export default SendPortfolio

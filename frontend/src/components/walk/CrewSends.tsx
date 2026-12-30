import { useState } from 'react'
import { Link } from 'react-router'
import { acceptanceApi } from '../../api/acceptance.ts'
import type { WalkCase } from '../../api/punchWalk.ts'
import type { AcceptanceLink, PunchDispatch } from '../../api/types.ts'
import { dispatchPlace, type TradeGroup, tradeWho } from '../../lib/punch.ts'
import { alreadySent, rememberPunchSent, sentPunch } from '../../lib/punchSends.ts'
import { punchTabPath } from '../../lib/usePunchWalk.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import AcceptancePanel from '../case/AcceptancePanel.tsx'
import { punchApi } from '../../api/punch.ts'
import { errorMessage } from '../../api/request.ts'
import { recordLinkSent } from '../../lib/sentLinks.ts'

type Props = {
  of: WalkCase
  title: string
  groups: TradeGroup[]
  waiting: number
  messageOf: (caseName: string, address: string, group: TradeGroup, crewName: string) => string
  clientFirst?: boolean
}

const clientKey = 'client'

type Panel = { key: string; dispatch: PunchDispatch | null; acceptance: AcceptanceLink | null }

const clientPanel = (acceptance: AcceptanceLink): Panel => ({ key: clientKey, dispatch: null, acceptance })

const labelOf = (group: TradeGroup) => `${group.tradeKey ? '傳給' : '傳'}${tradeWho(group)}（${group.items.length}）`

function CrewSends({ of, title, groups, waiting, messageOf, clientFirst = false }: Props) {
  const [sent, setSent] = useState(() => sentPunch(of.id))
  const [panel, setPanel] = useState<Panel | null>(null)
  const [clientTold, setClientTold] = useState(false)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const left = groups.filter((group) => !alreadySent(sent, group))
  const next = left.find(({ tradeKey }) => tradeKey !== panel?.key)
  const openIsSent = panel !== null && (panel.key === clientKey ? clientTold : !left.some(({ tradeKey }) => tradeKey === panel.key))

  const open = (link: () => Promise<Panel>) =>
    void run(async () => {
      setError('')
      try {
        setPanel(await link())
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  const openCrew = ({ tradeKey }: TradeGroup) =>
    open(async () => {
      const dispatch = await punchApi.dispatchPunchTrade(of.id, tradeKey)
      return { key: tradeKey, dispatch, acceptance: null }
    })

  const openClient = () => open(async () => clientPanel(await acceptanceApi.link(of.id)))

  async function tellClient(token: string) {
    try {
      await recordLinkSent(token)
      setClientTold(true)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const clientButton = (tone: string) => (
    <button type="button" className={`button ${tone}`} disabled={busy} onClick={openClient}>
      驗收連結給業主
    </button>
  )

  return (
    <section className="stack" aria-label={title}>
      <h2 className="section-title">
        <span>
          {title} {groups.length > 0 && <span className="muted">{left.length > 0 ? `還有 ${left.length} 位沒傳` : '都傳了'}</span>}
        </span>
      </h2>
      <ErrorText message={error} />
      {groups.length > 0 && (
        <ul className="group walk-sends">
          {groups.map((group) => {
            const done = alreadySent(sent, group)
            const dispatch = panel?.key === group.tradeKey ? panel.dispatch : null
            return (
              <li key={group.tradeKey} className="group__item">
                <div className="walk-sends__row">
                  <span className="group__main">
                    <span className="group__title">{tradeWho(group)}</span>
                    <span className="muted">{group.items.length} 項</span>
                  </span>
                  {done && <span className="reminder-done">✓ 已傳</span>}
                  {!dispatch && (
                    <button type="button" className="button button--secondary button--small" aria-label={`${done ? '再' : ''}${labelOf(group)}`} disabled={busy || waiting > 0} onClick={() => openCrew(group)}>
                      {done ? '再傳' : '傳'}
                    </button>
                  )}
                </div>
                {dispatch && (
                  <ShareActions
                    reveal
                    token={dispatch.token}
                    place={dispatchPlace(dispatch)}
                    title={dispatch.crewName ? `傳給${dispatch.crewName}` : labelOf(group)}
                    message={messageOf(of.name, of.address, group, dispatch.crewName)}
                    previewLabel="預覽師傅畫面"
                    onShared={() => setSent(rememberPunchSent(of.id, group))}
                    onClose={() => setPanel(null)}
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
      {!clientFirst && panel?.key !== clientKey && clientButton('button--secondary')}
      {panel?.acceptance && (
        <AcceptancePanel of={of} link={panel.acceptance} onLink={(link) => setPanel(clientPanel(link))} onShared={() => void tellClient(panel.acceptance?.token ?? '')} onClose={() => setPanel(null)} />
      )}
      <ActionBar status={waiting > 0 ? `${waiting} 項還在存，存好就能傳` : undefined}>
        {next && (panel === null || openIsSent) ? (
          <button type="button" className="button button--primary" disabled={busy || waiting > 0} onClick={() => openCrew(next)}>
            {panel ? `下一位：${tradeWho(next)}（${next.items.length}）` : labelOf(next)}
          </button>
        ) : clientFirst && groups.length === 0 && !clientTold && !panel ? (
          clientButton('button--primary')
        ) : (
          <Link className={`button ${panel && !openIsSent ? 'button--secondary' : 'button--primary'}`} to={punchTabPath(of.id)}>
            回到驗收
          </Link>
        )}
      </ActionBar>
    </section>
  )
}

export default CrewSends

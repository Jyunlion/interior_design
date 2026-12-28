import { useState, type FormEvent } from 'react'
import { cleanMember, familyInvitation, familyMembers, maxFamilyMember, memberChoices } from '../../lib/family.ts'
import { lineShareUrl } from '../../lib/share.ts'
import type { Family } from '../../lib/useFamily.ts'
import { FamilyProblemText } from './FamilyTalk.tsx'
import '../../styles/family.css'

type Props = { token: string; place?: string; family: Family; what: string; why: string; howTo: string; onBecome?: (member: string) => void }

export const familyPanel = 'panel'

function OtherName({ onName }: { onName: (name: string) => void }) {
  const [typed, setTyped] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    const name = cleanMember(typed)
    if (name) {
      onName(name)
    }
  }

  return (
    <form className="family-write" onSubmit={submit}>
      <label className="field">
        <span>家人怎麼叫您？</span>
        <input className="input" value={typed} maxLength={maxFamilyMember} placeholder="例：奶奶" autoFocus onChange={(event) => setTyped(event.target.value)} />
      </label>
      <button type="submit" className="button button--secondary" disabled={!typed.trim()}>
        好
      </button>
    </form>
  )
}

function FamilyPanel({ token, place, family, what, why, howTo, onBecome = family.become }: Props) {
  const { member, opinions } = family
  const [choosing, setChoosing] = useState(false)
  const [typing, setTyping] = useState(false)
  const others = familyMembers(opinions).filter((name) => name !== member)

  function pick(name: string) {
    onBecome(name)
    setChoosing(false)
    setTyping(false)
  }

  return (
    <section className="card family no-print" aria-label="家人一起選">
      <div className="family__head">
        <h2>家人一起選</h2>
        <a className="button button--quiet button--small" href={lineShareUrl(familyInvitation(token, what, place))} target="_blank" rel="noreferrer">
          傳給家人一起看
        </a>
      </div>
      {member && !choosing ? (
        <>
          <p className="family__me">
            <span>
              您是<strong>{member}</strong>
            </span>
            <button type="button" className="button button--quiet button--small" onClick={() => setChoosing(true)}>
              換人
            </button>
          </p>
          <p className="muted">{howTo}家人打開這個連結就看得到，還不算決定。</p>
        </>
      ) : (
        <>
          <div className="chip-row family__names">
            <span>我是…</span>
            {memberChoices(opinions, member).map((name) => (
              <button key={name} type="button" className={`chip-link${name === member ? ' chip-link--active' : ''}`} onClick={() => pick(name)}>
                {name}
              </button>
            ))}
            {!typing && (
              <button type="button" className="chip-link" onClick={() => setTyping(true)}>
                其他
              </button>
            )}
          </div>
          {typing && <OtherName onName={pick} />}
          <p className="muted">{why}不點也能直接回覆。打開這個連結的人都看得到稱呼和意見。</p>
        </>
      )}
      <FamilyProblemText family={family} place={familyPanel} />
      {others.length > 0 && <p>說過意見的：{others.join('、')}</p>}
    </section>
  )
}

export default FamilyPanel

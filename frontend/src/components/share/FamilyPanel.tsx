import { useState, type FormEvent } from 'react'
import { cleanMember, familyInvitation, familyMembers, maxFamilyMember, memberChoices } from '../../lib/family.ts'
import { lineShareUrl } from '../../lib/share.ts'
import type { Family } from '../../lib/useFamily.ts'
import { FamilyProblemText } from './FamilyTalk.tsx'
import ShareFold from './ShareFold.tsx'
import '../../styles/family.css'

type Props = { token: string; place?: string; family: Family; what: string; onBecome?: (member: string) => void }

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

function FamilyPanel({ token, place, family, what, onBecome = family.become }: Props) {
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
    <ShareFold id="family-title" className="family no-print" title="家人一起選" meta={member ? `您是${member}` : others.length > 0 ? `${others.join('、')}說過意見` : undefined} open={family.problem?.place === familyPanel}>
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
          <p className="muted">按「喜歡」還不算決定。</p>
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
          <p className="muted">打開這個連結的人都看得到稱呼和意見。</p>
        </>
      )}
      <FamilyProblemText family={family} place={familyPanel} />
      <a className="button button--secondary" href={lineShareUrl(familyInvitation(token, what, place))} target="_blank" rel="noreferrer">
        傳給家人一起看
      </a>
    </ShareFold>
  )
}

export default FamilyPanel

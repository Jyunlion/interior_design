import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react'
import type { AgendaLine, AgendaLineInput } from '../api/types.ts'
import { type AgendaGroup, isDiscussed, talkGroups } from '../lib/meetingAgenda.ts'
import AgendaLineRow from './AgendaLineRow.tsx'

type Props = {
  caseId: number
  lines: AgendaLine[]
  busy: boolean
  onAnswer: (line: AgendaLine) => void
  onLeave: () => void
  onMove: (line: AgendaLine, move: AgendaLineInput['move']) => void
  onDrop: (line: AgendaLine) => void
  onChoose: (optionId: number, chosen: boolean) => Promise<boolean>
}

let leftAt: { caseId: number; key: string } | null = null

function AgendaTalk({ caseId, lines, busy, onAnswer, onLeave, onMove, onDrop, onChoose }: Props) {
  const [opened, setOpened] = useState(() => (leftAt?.caseId === caseId ? leftAt.key : ''))
  const list = useRef<HTMLDivElement>(null)
  const held = useRef<{ row: Element; top: number } | null>(null)

  useLayoutEffect(() => {
    if (leftAt) {
      list.current?.querySelector('[data-open]')?.scrollIntoView?.({ block: 'start' })
      leftAt = null
    }
  }, [])

  useLayoutEffect(() => {
    const moved = held.current ? held.current.row.getBoundingClientRect().top - held.current.top : 0
    held.current = null
    if (moved !== 0) {
      window.scrollBy(0, moved)
    }
  }, [opened])

  function toggle(key: string, row: Element | null) {
    held.current = row && { row, top: row.getBoundingClientRect().top }
    setOpened((current) => (current === key ? '' : key))
  }

  return (
    <div ref={list} className="agenda-talk" role="group" aria-label="這次要談的">
      {talkGroups(lines).map((group) => (
        <TalkGroup key={group.key} group={group}>
          {group.lines.map((line) => (
            <AgendaLineRow
              key={line.key}
              caseId={caseId}
              line={line}
              open={line.key === opened}
              busy={busy}
              onToggle={(row) => toggle(line.key, row)}
              onAnswer={onAnswer}
              onLeave={onLeave}
              onMove={(move) => onMove(line, move)}
              onDrop={() => onDrop(line)}
              onChoose={onChoose}
              onScreen={() => {
                leftAt = { caseId, key: line.key }
              }}
            />
          ))}
        </TalkGroup>
      ))}
    </div>
  )
}

function TalkGroup({ group: { label, lines }, children }: { group: AgendaGroup; children: ReactNode }) {
  const titleId = useId()
  const done = lines.filter(isDiscussed).length
  return (
    <section className="agenda-talk__group" aria-labelledby={titleId}>
      <h2 className="agenda-talk__head">
        <span id={titleId}>{label}</span>
        <span className="muted">{done === lines.length ? '✓ 都談過了' : `談過 ${done}／${lines.length}`}</span>
      </h2>
      <ul className="group">{children}</ul>
    </section>
  )
}

export default AgendaTalk

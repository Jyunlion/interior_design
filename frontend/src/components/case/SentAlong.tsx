import { useEffect, useState } from 'react'
import type { CaseCrewAssignment, CrewAssignmentInput } from '../../api/types.ts'
import { rememberTemplatesSeen, templatesSeen } from '../../lib/seenTemplates.ts'
import '../../styles/visit-rest.css'

type Lines = { standards: string[]; photoList: string[] }

type Props = { assignment: CaseCrewAssignment; onSave: (input: CrewAssignmentInput) => Promise<boolean> }

const parts = [
  { key: 'standards', title: '施工要求', counted: (count: number) => `施工要求 ${count} 條` },
  { key: 'photoList', title: '封起來前要拍', counted: (count: number) => `要拍 ${count} 項` },
] as const

function linesOf(assignment: CaseCrewAssignment): Lines {
  return { standards: assignment.standards ?? [], photoList: (assignment.photoItems ?? []).map(({ name }) => name) }
}

function SentAlong({ assignment, onSave }: Props) {
  const { trade } = assignment
  const [offered] = useState(() => linesOf(assignment))
  const [startsOpen] = useState(() => !templatesSeen(trade))
  const [saving, setSaving] = useState(false)
  const [sent, setSent] = useState(offered)
  const shown = parts.filter(({ key }) => offered[key].length > 0)
  const listed = shown.length > 0

  useEffect(() => {
    if (listed) {
      rememberTemplatesSeen(trade)
    }
  }, [listed, trade])

  if (!listed) {
    return null
  }

  async function toggle(key: keyof Lines, line: string) {
    const next = { ...sent, [key]: offered[key].filter((other) => (other === line ? !sent[key].includes(line) : sent[key].includes(other))) }
    setSaving(true)
    setSent(next)
    if (!(await onSave({ ...assignment, ...next }))) {
      setSent(sent)
    }
    setSaving(false)
  }

  const counts = shown.filter(({ key }) => sent[key].length > 0).map(({ key, counted }) => counted(sent[key].length))
  return (
    <details className="sent-along" open={startsOpen}>
      <summary>{counts.length > 0 ? `一起給師傅：${counts.join('、')}` : '沒有附施工要求和要拍的照片'}</summary>
      {shown.map(({ key, title }) => (
        <div key={key} role="group" aria-label={title}>
          <h4>{title}</h4>
          <ul>
            {offered[key].map((line) => (
              <li key={line}>
                <label className="checkbox">
                  <input type="checkbox" checked={sent[key].includes(line)} disabled={saving} onChange={() => void toggle(key, line)} />
                  {line}
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  )
}

export default SentAlong

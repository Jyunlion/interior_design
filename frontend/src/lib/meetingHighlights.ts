export type MeetingPoint = { about: string; text: string }

export type MeetingHighlights = { decided: MeetingPoint[]; changed: MeetingPoint[]; later: number; whole: boolean }

type Part = 'decided' | 'changed' | 'later'

const headings: Record<string, Part> = { 這次改了: 'changed', 下次再談: 'later', 待辦: 'later', 待辦事項: 'later', 待確認: 'later', 待討論: 'later' }

const undecided = '談過了，還沒有決定'

const shownDecided = 5
const shownChanged = 3
const longLine = 60
const longestSubject = 16

function headingOf(line: string): Part | undefined {
  return headings[line.replace(/^[【[■●#\s]+|[】\]：:\s]+$/g, '')]
}

function pointOf(line: string): MeetingPoint {
  const words = line.replace(/^(?:\d+[.、)）](?!\d)|[-・•*])\s*/, '')
  const at = words.search(/：|:(?!\d)/)
  return at > 0 && at <= longestSubject && at < words.length - 1 ? { about: words.slice(0, at), text: words.slice(at + 1).trim() } : { about: '', text: words }
}

function sortedLines(body: string): Record<Part, string[]> {
  const parts: Record<Part, string[]> = { decided: [], changed: [], later: [] }
  let part: Part = 'decided'
  for (const line of body.split('\n').map((written) => written.trim()).filter(Boolean)) {
    const next = headingOf(line)
    if (next) {
      part = next
    } else {
      parts[part].push(line)
    }
  }
  return parts
}

export function meetingHighlights(body: string): MeetingHighlights {
  const { decided, changed, later } = sortedLines(body)
  const settled = decided.filter((line) => !line.endsWith(undecided))
  const shown = [...settled.slice(0, shownDecided), ...changed.slice(0, shownChanged)]
  return {
    decided: settled.slice(0, shownDecided).map(pointOf),
    changed: changed.slice(0, shownChanged).map(pointOf),
    later: later.length + decided.length - settled.length,
    whole: shown.length === decided.length + changed.length + later.length && shown.every((line) => line.length <= longLine),
  }
}

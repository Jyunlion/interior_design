import { useRef, useState } from 'react'

export function useStatementMatch<Match>(read: (text: string) => Promise<Match>) {
  const [shown, setShown] = useState<{ round: number; match: Match } | null>(null)
  const source = useRef({ round: 0, text: '' })
  const round = shown?.round ?? 0

  async function start(text: string) {
    const match = await read(text)
    source.current = { round: source.current.round + 1, text }
    setShown({ round: source.current.round, match })
  }

  async function again() {
    const from = source.current
    const match = await read(from.text).catch(() => null)
    if (match && source.current === from) {
      setShown({ round: from.round, match })
    }
  }

  return { match: shown?.match ?? null, keyOf: (line: number) => `${round}-${line}`, start, again }
}

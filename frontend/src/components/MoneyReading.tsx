import { useEffect, useState } from 'react'
import { readMoney } from '../lib/format.ts'
import ErrorText from './ErrorText.tsx'

const typingPause = 800

type Props = { text: string; explained?: boolean }

function MoneyReading({ text, explained = false }: Props) {
  const [settled, setSettled] = useState(text)
  const { understood, problem } = readMoney(text)

  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), typingPause)
    return () => clearTimeout(timer)
  }, [text])

  if (understood) {
    return (
      <p className="hint money-reading" role="status">
        {understood}
      </p>
    )
  }
  return <ErrorText message={!explained && settled === text ? problem : ''} />
}

export default MoneyReading

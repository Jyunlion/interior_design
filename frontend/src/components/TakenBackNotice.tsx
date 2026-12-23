import { useEffect, useRef } from 'react'
import { revealHeading } from '../lib/reveal.ts'
import '../styles/taken-back.css'

function TakenBackNotice({ resendLabel }: { resendLabel: string }) {
  const box = useRef<HTMLParagraphElement>(null)

  useEffect(() => revealHeading(box.current), [])

  return (
    <p ref={box} tabIndex={-1} className="notice taken-back" role="status">
      收回來了，業主手上的舊連結已失效。改好再按「{resendLabel}」重傳。
    </p>
  )
}

export default TakenBackNotice

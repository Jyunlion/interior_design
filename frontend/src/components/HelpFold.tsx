import type { ReactNode } from 'react'

export default function HelpFold({ topic, children }: { topic: string; children: ReactNode }) {
  return (
    <details className="help-fold no-print">
      <summary>{topic}</summary>
      <p className="hint">{children}</p>
    </details>
  )
}

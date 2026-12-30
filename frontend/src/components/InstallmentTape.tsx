import type { CSSProperties } from 'react'
import type { StageState, TapeStage } from '../lib/installmentTape.ts'
import '../styles/installment-tape.css'

const narrowestNumbered = 5

export type StageWords = Record<StageState, string> & { paid: string; partlyPaid: string; reported?: string }

function stageWord({ paid, reported = 0, state }: TapeStage, words: StageWords): string {
  if (paid >= 100) {
    return words.paid
  }
  if (reported > 0 && words.reported) {
    return words.reported
  }
  return paid > 0 ? words.partlyPaid : words[state]
}

function stageLook({ paid, reported = 0, state }: TapeStage): string {
  const part = paid >= 100 ? 'paid' : paid > 0 || reported > 0 ? 'split' : ''
  return ['installment-tape__stage', `installment-tape__stage--${state}`, part && `installment-tape__stage--${part}`].filter(Boolean).join(' ')
}

function Stage({ stage }: { stage: TapeStage }) {
  const { number, from, width, paid, reported = 0 } = stage
  const style = { left: `${from}%`, width: `${width}%`, '--paid': `${paid}%`, '--reported': `${paid + reported}%` } as CSSProperties
  return (
    <span className={stageLook(stage)} style={style}>
      {width >= narrowestNumbered && <span>{number}</span>}
    </span>
  )
}

function InstallmentTape({ stages, label, words }: { stages: TapeStage[]; label: string; words: StageWords }) {
  const facts = stages.map((stage) => `第 ${stage.number} 期${stageWord(stage, words)}`)
  return (
    <div className="installment-tape" role="img" aria-label={`${label}：${facts.join('、')}`}>
      {stages.map((stage) => (
        <Stage key={stage.id} stage={stage} />
      ))}
    </div>
  )
}

export default InstallmentTape

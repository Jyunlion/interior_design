import { type FormEvent, type ReactNode, useState } from 'react'
import { designStepNameLimit } from '../../lib/designSchedule.ts'

type Props = {
  name: string
  dueOn: string
  laterCount?: number
  submitLabel: string
  busy: boolean
  onSubmit: (input: { name: string; dueOn: string; shiftLater: boolean }) => void
  onCancel: () => void
  onDelete?: () => void
  onSkip?: () => void
  datePreview?: (dueOn: string, shiftLater: boolean) => ReactNode
}

function DesignStepForm({ name: initialName, dueOn: initialDueOn, laterCount = 0, submitLabel, busy, onSubmit, onCancel, onDelete, onSkip, datePreview }: Props) {
  const [name, setName] = useState(initialName)
  const [dueOn, setDueOn] = useState(initialDueOn)
  const canShift = laterCount > 0 && dueOn !== '' && dueOn !== initialDueOn
  const direction = dueOn < initialDueOn ? '提前' : '順延'
  const incomplete = busy || !name.trim() || !dueOn

  function submit(event: FormEvent) {
    event.preventDefault()
    onSubmit({ name: name.trim(), dueOn, shiftLater: canShift })
  }

  return (
    <form className="design-step-form" onSubmit={submit}>
      <label className="field">
        步驟名稱
        <input className="input" value={name} maxLength={designStepNameLimit} required onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        日期
        <input className="input" type="date" value={dueOn} required onChange={(e) => setDueOn(e.target.value)} />
      </label>
      {dueOn !== '' && datePreview?.(dueOn, canShift)}
      <button type="submit" className="button button--primary" disabled={incomplete}>
        {canShift ? `儲存，後面 ${laterCount} 步一起${direction}` : submitLabel}
      </button>
      {canShift && (
        <button type="button" className="button button--secondary" disabled={incomplete} onClick={() => onSubmit({ name: name.trim(), dueOn, shiftLater: false })}>
          只改這一步
        </button>
      )}
      <div className="design-step-form__more">
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
        {onSkip && (
          <button type="button" className="button button--quiet button--small" disabled={busy} onClick={onSkip}>
            不需要
          </button>
        )}
        {onDelete && (
          <button type="button" className="button button--danger-text button--small" disabled={busy} onClick={onDelete}>
            刪除這一步
          </button>
        )}
      </div>
    </form>
  )
}

export default DesignStepForm

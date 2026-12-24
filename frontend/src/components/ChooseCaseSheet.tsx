import { Link } from 'react-router'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import { useQuickCases } from '../lib/useQuickCases.ts'
import LoadRetryNotice from './LoadRetryNotice.tsx'
import { CasePicker } from './quick/QuickCaseBar.tsx'

type Props = { title: string; onChoose: (caseId: number) => void; onClose: () => void }

function ChooseCaseSheet({ title, onChoose, onClose }: Props) {
  const { cases, phase, reload } = useQuickCases()
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label={`關閉${title}`} onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{title}</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        {cases.length > 0 && <CasePicker cases={cases} onChoose={onChoose} />}
        {phase === 'loading' && <p className="muted">載入中…</p>}
        {phase === 'failed' && <LoadRetryNotice text="案件沒載入。" onRetry={reload} />}
        {phase === 'ready' && cases.length === 0 && (
          <Link className="button button--primary button--block" to="/cases/new">
            新增案件
          </Link>
        )}
      </div>
    </>
  )
}

export default ChooseCaseSheet

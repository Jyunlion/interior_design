import { useEffect } from 'react'
import { lastCaseKey } from '../../lib/quickDraftKeys.ts'
import { showQuickPageCase, type QuickPageCase } from '../../lib/quickPageCase.ts'
import { useWideScreen } from '../../lib/useWideScreen.ts'
import QuickButton from './QuickButton.tsx'
import { store } from '../../lib/deviceStore.ts'

type Props = { pageCase?: QuickPageCase }

function QuickCaptureButton({ pageCase }: Props) {
  const inSideNav = useWideScreen()
  const caseId = pageCase?.id
  const caseName = pageCase?.name ?? ''

  useEffect(() => {
    if (caseId) {
      store(lastCaseKey, { id: caseId })
      return showQuickPageCase({ id: caseId, name: caseName })
    }
  }, [caseId, caseName])

  if (inSideNav) {
    return null
  }
  return (
    <div className={pageCase && 'quick-bar'}>
      <QuickButton pageCase={pageCase} labelled={pageCase !== undefined} />
    </div>
  )
}

export default QuickCaptureButton

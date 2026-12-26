import { useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import type { Case } from '../api/types.ts'
import DrawingSheet from '../components/drawings/DrawingSheet.tsx'
import SheetHead from '../components/drawings/SheetHead.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PlanSpots from '../components/plan/PlanSpots.tsx'
import { sheetsInOrder } from '../lib/drawingGroups.ts'
import { drawingPath } from '../lib/drawingUpdates.ts'
import { useCaseDrawings, useDrawingReviews } from '../lib/useCaseDrawings.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import { useSheetPlan } from '../lib/useSheetPins.ts'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'
import { useLinkOpens } from '../lib/useLinkOpens.ts'

function DrawingSheetPage() {
  const params = useParams()
  const caseId = Number(params.caseId)
  const groupId = Number(params.groupId)
  const { state } = useLocation()
  const navigate = useNavigate()
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [caseError, setCaseError] = useState('')
  const drawings = useCaseDrawings(caseId)
  const reviews = useDrawingReviews(caseId)
  const sheetPlan = useSheetPlan(caseId, groupId)
  const findOpen = useLinkOpens(caseId)
  const { load: reloadCase } = useFreshLoad(caseId, () => casePageApi.getCase(caseId), setCaseData, (failure) => setCaseError(errorMessage(failure)))
  const sheets = useMemo(() => sheetsInOrder(drawings.groups), [drawings.groups])
  const at = sheets.findIndex(({ latest }) => latest.groupId === groupId)
  const error = caseError || drawings.error || reviews.error

  if (!caseData || at < 0) {
    return (
      <main className="page page--wide">
        <SheetHead caseId={caseId} title="圖面" />
        <ErrorText message={error} />
        {!error && <p className="muted">{caseData && drawings.loaded ? '這張圖面已經刪除了。' : '載入中…'}</p>}
      </main>
    )
  }

  return (
    <PlanSpots caseId={caseId} version={drawings.documents}>
      <DrawingSheet
        caseData={caseData}
        sheets={sheets}
        at={at}
        drawings={drawings}
        reviews={reviews}
        sheetPlan={sheetPlan}
        findOpen={findOpen}
        error={error}
        onStep={(step) => void navigate(drawingPath(caseId, sheets[at + step].latest.groupId), { replace: true, state: state as unknown })}
        onChanged={() => {
          drawings.reload()
          sheetPlan.reload()
          void reloadCase()
        }}
      />
    </PlanSpots>
  )
}

export default DrawingSheetPage

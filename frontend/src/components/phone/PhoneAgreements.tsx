import { Suspense, useEffect, useState } from 'react'
import type { PhoneAgreement, PhoneAgreementPlace, PhoneAgreementVisit, PlacedPhoneAgreement } from '../../api/types.ts'
import { onAgreement } from '../../lib/phoneAgreements.ts'
import { useIdlePreload } from '../../lib/useIdlePreload.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import MoreRows from '../MoreRows.tsx'
import { AgreementForm } from './lazyAgreement.ts'
import AgreementRow from './AgreementRow.tsx'
import '../../styles/phone-agreements.css'

const shownFirst = 3

type About = { visit: PhoneAgreementVisit; agreements: PhoneAgreement[] } | { visit?: undefined; agreements: PlacedPhoneAgreement[] }

type Props = About & { place: PhoneAgreementPlace; crewName: string; startsOpen?: boolean; hiddenWhenEmpty?: boolean; onClosed?: () => void; onChanged: () => void }

function PhoneAgreements({ place, crewName, visit, agreements, startsOpen = false, hiddenWhenEmpty = false, onClosed, onChanged }: Props) {
  useIdlePreload(AgreementForm)
  const [open, setOpen] = useState(false)
  const [all, setAll] = useState(false)
  const [justSaved, setJustSaved] = useState(0)
  const { visitId, contactId } = place
  const changed = useLatestCallback(onChanged)
  const recording = open || startsOpen

  useEffect(() => onAgreement({ visitId, contactId }, changed), [visitId, contactId, changed])

  function close() {
    if (justSaved) {
      onChanged()
    }
    setOpen(false)
    setJustSaved(0)
    onClosed?.()
  }

  if (hiddenWhenEmpty && !recording && agreements.length === 0) {
    return null
  }
  const listed = agreements.filter(({ id }) => id !== justSaved)
  return (
    <section className="agreements" aria-label="電話講好的">
      <div className="agreements__head">
        <h3 className="section-title">電話講好的</h3>
        {recording ? (
          justSaved === 0 && (
            <button type="button" className="button button--quiet button--small" onClick={close}>
              先不記
            </button>
          )
        ) : (
          <button type="button" className="button button--secondary button--small" onClick={() => setOpen(true)}>
            記下講好的
          </button>
        )}
      </div>
      {recording && (
        <Suspense fallback={<p className="muted">載入中…</p>}>
          <AgreementForm place={place} onSaved={({ id }) => setJustSaved(id)} onClose={close} />
        </Suspense>
      )}
      {listed.length > 0 && (
        <ul className="agreements__list">
          {(all ? listed : listed.slice(0, shownFirst)).map((agreement) => (
            <AgreementRow key={agreement.id} agreement={agreement} visit={visit ?? ('visit' in agreement ? (agreement as PlacedPhoneAgreement).visit : null)} crewNow={crewName} showsVisit={!visit} onChanged={onChanged} />
          ))}
          <MoreRows hidden={Math.max(0, listed.length - shownFirst)} open={all} onToggle={() => setAll(!all)} unit="筆" />
        </ul>
      )}
    </section>
  )
}

export default PhoneAgreements

import { useEffect, useState } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import type { BackupStatus, Studio, StudioLogo } from '../api/types.ts'
import CalendarSubscription from '../components/CalendarSubscription.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import StudioBackup from '../components/studio/StudioBackup.tsx'
import StudioDevices from '../components/studio/StudioDevices.tsx'
import StudioPartForm, { type AfterSaving } from '../components/studio/StudioPartForm.tsx'
import StudioPartList from '../components/studio/StudioPartList.tsx'
import WordingForm from '../components/studio/WordingForm.tsx'
import { rememberIssuesInvoices } from '../lib/receiptNo.ts'
import { rememberMessageStyle } from '../lib/keptStyle.ts'
import { asStudioPart, isFormPart, type StudioPart, studioPartTitles } from '../lib/studioParts.ts'
import { partsToFill, safeReturnPath, type StudioFormPart, type StudioNeed, studioNeed } from '../lib/studioProfile.ts'
import { rememberTargetMargin } from '../lib/targetMargin.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import NotFoundPage from './NotFoundPage.tsx'
import '../styles/studio-parts.css'
import { studioLogoApi } from '../api/studioLogo.ts'
import { errorMessage } from '../api/request.ts'

const fillOrder: StudioFormPart[] = ['brand', 'contact', 'bank']

function nextToFill(studio: Studio, need: StudioNeed | null, part: StudioPart): StudioFormPart | undefined {
  const place = (fillOrder as StudioPart[]).indexOf(part)
  return need && place >= 0 ? partsToFill(studio, need).find((other) => fillOrder.indexOf(other) > place) : undefined
}

function StudioPage() {
  const { part: wanted } = useParams()
  const [search] = useSearchParams()
  const wide = useWideScreen()
  const [studio, setStudio] = useState<Studio | null>(null)
  const [logo, setLogo] = useState<StudioLogo | null>(null)
  const [backup, setBackup] = useState<BackupStatus | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .getStudio()
      .then(setStudio)
      .catch((failure) => setError(errorMessage(failure)))
    studioLogoApi
      .get()
      .then((response) => setLogo(response.logo ?? null))
      .catch(() => setLogo(null))
    api
      .backupStatus()
      .then(setBackup)
      .catch(() => setBackup(null))
  }, [])

  const asked = asStudioPart(wanted)
  if (wanted !== undefined && !asked) {
    return <NotFoundPage />
  }

  const returnTo = safeReturnPath(search.get('return'))
  const need = returnTo ? studioNeed(search.get('need')) : null
  const query = search.size > 0 ? `?${search}` : ''
  const firstGap = !asked && need && studio ? partsToFill(studio, need)[0] : undefined
  if (firstGap) {
    return <Navigate replace to={`/studio/${firstGap}${query}`} />
  }

  const part = asked
  const needsStudio = part !== null && (isFormPart(part) || part === 'wording')
  const findingGap = !part && need !== null && !studio && !error
  if (!part && wide && !findingGap) {
    return <Navigate replace to={`/studio/brand${query}`} />
  }

  function afterSaving(): AfterSaving | null {
    if (!returnTo || !studio || !part) {
      return null
    }
    const next = nextToFill(studio, need, part)
    return next ? { to: `/studio/${next}${query}`, next } : { to: returnTo }
  }

  function handleSaved(stored: Studio) {
    setStudio(stored)
    rememberTargetMargin(stored.targetMarginPercent)
    rememberIssuesInvoices(stored.issuesInvoices)
    rememberMessageStyle(stored.messageStyle)
  }

  return (
    <main className={`page${wide ? ' page--wide desk' : ''}${needsStudio ? ' page--with-bar' : ''}`}>
      <PageHeader title={wide || !part ? '工作室資料' : studioPartTitles[part]} backTo={returnTo ?? (part && !wide ? '/studio' : '/')} />
      {findingGap && <p className="muted">載入中…</p>}
      {!findingGap && (wide || !part) && (
        <div className="desk__side">
          {!part && <ErrorText message={error} />}
          <StudioPartList studio={studio} logo={logo} backup={backup} opened={part} query={query} />
        </div>
      )}
      {!findingGap && part && (
        <div className="desk__main">
          <div className="studio-part stack">
            {wide && <h2 className="section-title">{studioPartTitles[part]}</h2>}
            {isFormPart(part) && studio && <StudioPartForm key={part} studio={studio} part={part} logo={logo} after={afterSaving()} onLogo={setLogo} onSaved={handleSaved} />}
            {part === 'wording' && studio && <WordingForm studio={studio} returnTo={returnTo} onSaved={handleSaved} />}
            {needsStudio && !studio && !error && <p className="muted">載入中…</p>}
            {needsStudio && <ErrorText message={error} />}
            {part === 'calendar' && <CalendarSubscription />}
            {part === 'backup' && <StudioBackup status={backup} onDownload={() => setBackup((current) => current && { ...current, lastExportAt: new Date().toISOString() })} />}
            {part === 'devices' && <StudioDevices />}
          </div>
        </div>
      )}
    </main>
  )
}

export default StudioPage

import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { AgreedDesign as Agreed, ShareView } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import AgreedDesign from '../components/share/AgreedDesign.tsx'
import PrintButton from '../components/share/PrintButton.tsx'
import ShareTopBar from '../components/share/ShareTopBar.tsx'
import StudioFooter from '../components/StudioFooter.tsx'
import { formatDate, todayInTaipei } from '../lib/format.ts'
import { usePageTitle } from '../lib/pageTitle.ts'
import { useStudioLook } from '../lib/useStudioLook.ts'
import { shareApi } from '../api/share.ts'
import { errorMessage } from '../api/request.ts'

function AgreedDesignPage() {
  const token = useParams().token ?? ''
  const [view, setView] = useState<ShareView | null>(null)
  const [agreed, setAgreed] = useState<Agreed | null>(null)
  const [error, setError] = useState('')
  usePageTitle(view ? ['定案內容', view.studio?.name].filter(Boolean).join('｜') : '')
  useStudioLook(view?.color)

  useEffect(() => {
    Promise.all([shareApi.getShare(token), shareApi.getShareFinal(token)])
      .then(([shared, found]) => {
        if (shared.kind !== 'progress' || !shared.progress) {
          throw new Error('這個連結沒有定案內容')
        }
        setView(shared)
        setAgreed(found)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [token])

  if (!view?.progress || !agreed) {
    return <main className="page page--narrow">{error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}</main>
  }
  return (
    <main className="page share-page closing-pack">
      <header className="doc-header">
        <ShareTopBar logo={view.logo} studioName={view.studio?.name} />
        <p className="doc-header__kind">
          {view.studio?.name && `${view.studio.name}・`}定案內容
        </p>
        <h1>{view.case.name}</h1>
        {view.case.address && !view.case.name.includes(view.case.address) && <p className="muted doc-header__address">{view.case.address}</p>}
        <p className="print-only">列印日期 {formatDate(todayInTaipei())}</p>
      </header>
      <AgreedDesign token={token} agreed={agreed} progress={view.progress} />
      {view.studio && <StudioFooter studio={view.studio} />}
      <div className="button-row no-print">
        <PrintButton variant="primary" onPrint={() => window.print()}>
          列印或存成 PDF
        </PrintButton>
        <Link className="button button--quiet" to={`/s/${token}`}>
          回進度連結
        </Link>
      </div>
    </main>
  )
}

export default AgreedDesignPage

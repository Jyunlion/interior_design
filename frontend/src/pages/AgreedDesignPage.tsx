import { Link, useParams } from 'react-router'
import AgreedDesign from '../components/share/AgreedDesign.tsx'
import BusyPhotos from '../components/share/BusyPhotos.tsx'
import PrintButton from '../components/share/PrintButton.tsx'
import ShareLoading from '../components/share/ShareLoading.tsx'
import ShareTopBar from '../components/share/ShareTopBar.tsx'
import StudioFooter from '../components/StudioFooter.tsx'
import { formatDate, todayInTaipei } from '../lib/format.ts'
import { usePageTitle } from '../lib/pageTitle.ts'
import { useProgressExtra } from '../lib/useProgressExtra.ts'
import { useStudioLook } from '../lib/useStudioLook.ts'
import { shareApi } from '../api/share.ts'

function AgreedDesignPage() {
  const token = useParams().token ?? ''
  const { loaded, failure, retry } = useProgressExtra(token, shareApi.getShareFinal, '這個連結沒有定案內容')
  usePageTitle(loaded ? ['定案內容', loaded.view.studio?.name].filter(Boolean).join('｜') : '')
  useStudioLook(loaded?.view.color)

  if (!loaded) {
    return <ShareLoading token={token} title="還沒有定案內容" failure={failure} onRetry={retry} />
  }
  const { view, progress, extra: agreed } = loaded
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
      <AgreedDesign token={token} agreed={agreed} progress={progress} />
      {view.studio && <StudioFooter studio={view.studio} />}
      <div className="button-row no-print">
        <PrintButton variant="primary" onPrint={() => window.print()}>
          列印或存成 PDF
        </PrintButton>
        <Link className="button button--quiet" to={`/s/${token}`}>
          回進度連結
        </Link>
      </div>
      <BusyPhotos />
    </main>
  )
}

export default AgreedDesignPage

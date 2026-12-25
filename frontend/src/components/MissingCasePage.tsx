import PageHeader from './PageHeader.tsx'

function MissingCasePage({ title }: { title: string }) {
  return (
    <main className="page">
      <PageHeader title={title} backTo="/" />
      <p className="empty">找不到這個案件，可能已經刪除。</p>
    </main>
  )
}

export default MissingCasePage

import AppNav from '../components/AppNav.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { needsNetworkMessage } from '../lib/network.ts'

function NeedsNetworkPage() {
  return (
    <main className="page page--with-bar">
      <PageHeader title="沒有網路" backTo="/" />
      <p className="empty" role="status">
        {needsNetworkMessage}，連上後會自己打開。
      </p>
      <AppNav />
    </main>
  )
}

export default NeedsNetworkPage

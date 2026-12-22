import type { Studio } from '../../api/types.ts'
import StudioFooter from '../StudioFooter.tsx'
import LargeTextToggle from './LargeTextToggle.tsx'

function ClosedLink({ message, studio }: { message: string; studio: Studio }) {
  return (
    <main className="page share-page">
      <header className="doc-header">
        <LargeTextToggle />
        {studio.name && <p className="doc-header__kind">{studio.name}</p>}
        <h1>這個連結已停用</h1>
      </header>
      <p className="notice notice--warning" role="alert">
        {message}
      </p>
      <p>找不到新連結，或有任何疑問，請直接聯絡設計師：</p>
      <StudioFooter studio={studio} />
    </main>
  )
}

export default ClosedLink

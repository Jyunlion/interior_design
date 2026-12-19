import { Link } from 'react-router'

type Props = {
  shared?: boolean
}

function NotFoundPage({ shared = false }: Props) {
  return (
    <main className="page page--narrow not-found">
      <h1>{shared ? '這個連結打不開' : '找不到這個頁面'}</h1>
      {shared ? (
        <p className="muted">連結可能輸入不完整或已失效，請向設計師索取新的連結。</p>
      ) : (
        <>
          <p className="muted">網址可能打錯了，或這個頁面已經不存在。</p>
          <Link className="button button--primary" to="/">
            回首頁
          </Link>
        </>
      )}
    </main>
  )
}

export default NotFoundPage

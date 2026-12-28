import { Link, useInRouterContext, useLocation } from 'react-router'

function LinkFromHere({ crew }: { crew: boolean }) {
  const { pathname, search, hash } = useLocation()
  return (
    <Link className="share-actions__wording" to={`/studio/wording?return=${encodeURIComponent(pathname + search + hash)}${crew ? '&for=crew' : ''}`}>
      改我的口氣
    </Link>
  )
}

function WordingLink({ crew }: { crew: boolean }) {
  return useInRouterContext() ? <LinkFromHere crew={crew} /> : null
}

export default WordingLink

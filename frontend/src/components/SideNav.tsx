import { useEffect, useEffectEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { focusRegion } from '../lib/focus.ts'
import { focusSearchField, searchField } from '../lib/openSearch.ts'
import { useQuickPageCase } from '../lib/quickPageCase.ts'
import { asksForSearch } from '../lib/searchShortcut.ts'
import NavIcon, { type NavShape } from './NavIcon.tsx'
import QuickButton from './quick/QuickButton.tsx'
import '../styles/side-nav.css'

type Place = { to: string; label: string; icon: NavShape; covers?: string[]; shortcuts?: string }

const daily: Place[] = [
  { to: '/', label: '案件', icon: 'cases', covers: ['/cases', '/quotes', '/proposals', '/change-orders', '/design-agreements', '/construction-contracts'] },
  { to: '/money', label: '收支', icon: 'money' },
  { to: '/catalog', label: '素材庫', icon: 'catalog' },
  { to: '/search', label: '搜尋', icon: 'search', shortcuts: '/ Control+K Meta+K' },
]

const people: Place[] = [
  { to: '/schedule', label: '工班行程', icon: 'schedule' },
  { to: '/materials', label: '還沒到場的料', icon: 'materials' },
  { to: '/intakes', label: '洽談中的客人', icon: 'intakes' },
  { to: '/design-board', label: '設計中的案件', icon: 'designs' },
  { to: '/crews', label: '師傅通訊錄', icon: 'crews' },
]

const settings: Place[] = [{ to: '/studio', label: '工作室資料', icon: 'studio' }]

function currentIn({ to, covers = [] }: Place, pathname: string): 'page' | 'true' | undefined {
  if (pathname === to) {
    return 'page'
  }
  return [...covers, to].some((path) => path !== '/' && pathname.startsWith(`${path}/`)) ? 'true' : undefined
}

function PlaceLinks({ places, pathname }: { places: Place[]; pathname: string }) {
  return (
    <ul className="side-nav__places">
      {places.map((place) => (
        <li key={place.to}>
          <Link className="side-nav__link" to={place.to} aria-current={currentIn(place, pathname)} aria-keyshortcuts={place.shortcuts}>
            <NavIcon shape={place.icon} />
            {place.label}
          </Link>
        </li>
      ))}
    </ul>
  )
}

function SideNav() {
  const { pathname } = useLocation()
  const pageCase = useQuickPageCase()
  const navigate = useNavigate()
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (!asksForSearch(event)) {
      return
    }
    event.preventDefault()
    if (focusSearchField()) {
      document.querySelector<HTMLInputElement>(`#${searchField}`)?.select()
    } else {
      void navigate('/search')
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent) => press(event)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])
  return (
    <nav className="side-nav" aria-label="主要導覽">
      <button type="button" className="side-nav__skip" onClick={() => focusRegion(document.querySelector('main'))}>
        跳到內容
      </button>
      <div className="side-nav__quick">
        <QuickButton pageCase={pageCase} labelled />
      </div>
      <PlaceLinks places={daily} pathname={pathname} />
      <PlaceLinks places={people} pathname={pathname} />
      <PlaceLinks places={settings} pathname={pathname} />
    </nav>
  )
}

export default SideNav

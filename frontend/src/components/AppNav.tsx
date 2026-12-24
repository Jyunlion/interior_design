import { NavLink } from 'react-router'
import { keepKeyboardForSearch } from '../lib/openSearch.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import QuickCaptureButton from './quick/QuickCaptureButton.tsx'

function AppNav() {
  if (useWideScreen()) {
    return null
  }
  return (
    <nav className="app-nav" aria-label="主要導覽">
      <div className="app-nav__inner">
        <NavLink className="app-nav__link" to="/" end>
          案件
        </NavLink>
        <NavLink className="app-nav__link" to="/money">
          收支
        </NavLink>
        <QuickCaptureButton />
        <NavLink className="app-nav__link" to="/catalog">
          素材庫
        </NavLink>
        <NavLink className="app-nav__link" to="/search" onClick={keepKeyboardForSearch}>
          搜尋
        </NavLink>
      </div>
    </nav>
  )
}

export default AppNav

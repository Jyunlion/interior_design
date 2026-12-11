import { NavLink } from 'react-router'

function AppNav() {
  return (
    <nav className="app-nav" aria-label="主要導覽">
      <div className="app-nav__inner">
        <NavLink className="app-nav__link" to="/" end>
          案件
        </NavLink>
        <NavLink className="button button--primary" to="/cases/new">
          新增案件
        </NavLink>
        <NavLink className="app-nav__link" to="/money">
          收支
        </NavLink>
        <NavLink className="app-nav__link" to="/catalog">
          項目庫
        </NavLink>
        <NavLink className="app-nav__link" to="/search">
          搜尋
        </NavLink>
      </div>
    </nav>
  )
}

export default AppNav

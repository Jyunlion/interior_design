import { NavLink } from 'react-router'
import { inspirationsPath } from '../lib/inspirationPlaces.ts'
import { materialsPath } from '../lib/materials.ts'
import '../styles/materials.css'

const optionClass = ({ isActive }: { isActive: boolean }) => `segmented__option library-switch__option${isActive ? ' segmented__option--active' : ''}`

function LibrarySwitch() {
  return (
    <nav className="segmented library-switch" aria-label="素材庫分類">
      <NavLink className={optionClass} to="/catalog" end>
        報價項目
      </NavLink>
      <NavLink className={optionClass} to={materialsPath}>
        材料
      </NavLink>
      <NavLink className={optionClass} to={inspirationsPath}>
        靈感
      </NavLink>
      <NavLink className={optionClass} to="/catalog/portfolio">
        作品集
      </NavLink>
    </nav>
  )
}

export default LibrarySwitch

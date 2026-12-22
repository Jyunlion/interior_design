import { Link } from 'react-router'
import AppNav from '../components/AppNav.tsx'
import LibrarySwitch from '../components/LibrarySwitch.tsx'
import MaterialBrowser, { MaterialSummary } from '../components/MaterialBrowser.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { materialPath, newMaterialPath } from '../lib/materials.ts'

function MaterialsPage() {
  return (
    <main className="page page--with-bar">
      <PageHeader title="材料庫" />
      <LibrarySwitch />
      <Link className="button button--secondary button--block" to={newMaterialPath}>
        ＋ 新增材料
      </Link>
      <MaterialBrowser
        empty={<p className="empty">還沒有材料。把常用的磁磚、地板、五金拍下來，選材和下訂時直接帶入。</p>}
        renderRow={(material) => (
          <Link className="group__link material-row" to={materialPath(material.id)}>
            <MaterialSummary material={material} />
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </Link>
        )}
      />
      <AppNav />
    </main>
  )
}

export default MaterialsPage

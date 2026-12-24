import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import MaterialEditor from '../components/MaterialEditor.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { leaveQuietly } from '../lib/leaving.ts'
import { besideMaterialsPath, materialsPath } from '../lib/materials.ts'
import { isWideScreen } from '../lib/useWideScreen.ts'

function MaterialPage() {
  const { materialId } = useParams()
  const id = materialId === undefined ? null : Number(materialId)
  const navigate = useNavigate()
  const [opensBeside] = useState(isWideScreen)

  function backToLibrary() {
    leaveQuietly(() => navigate(materialsPath, { replace: true }))
  }

  if (opensBeside) {
    return <Navigate to={besideMaterialsPath(id ?? 'new')} replace />
  }
  return (
    <main className="page page--with-bar">
      <PageHeader title={id === null ? '新增材料' : '材料'} backTo={materialsPath} />
      <MaterialEditor key={id} id={id} onStored={backToLibrary} onDeleted={backToLibrary} />
    </main>
  )
}

export default MaterialPage

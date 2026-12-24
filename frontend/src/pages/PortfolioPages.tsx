import { Route, Routes } from 'react-router'
import PortfolioPage from './PortfolioPage.tsx'
import PortfolioWorkPage from './PortfolioWorkPage.tsx'

function PortfolioPages() {
  return (
    <Routes>
      <Route index element={<PortfolioPage />} />
      <Route path="new" element={<PortfolioWorkPage key="new" />} />
      <Route path=":workId" element={<PortfolioWorkPage />} />
    </Routes>
  )
}

export default PortfolioPages

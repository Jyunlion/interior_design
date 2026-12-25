import { Route, Routes } from 'react-router'
import NotFoundPage from './NotFoundPage.tsx'
import PortfolioPage from './PortfolioPage.tsx'
import PortfolioWorkPage from './PortfolioWorkPage.tsx'

function PortfolioPages() {
  return (
    <Routes>
      <Route index element={<PortfolioPage />} />
      <Route path="new" element={<PortfolioWorkPage key="new" />} />
      <Route path=":workId" element={<PortfolioWorkPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default PortfolioPages

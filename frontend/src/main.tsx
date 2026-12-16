import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { installErrorReporting } from './lib/errorReport.ts'
import { isSharePath, SharePage } from './sharePage.ts'

installErrorReporting()

function renderApp() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
}

if (isSharePath(window.location.pathname)) {
  void SharePage.preload().then(renderApp)
} else {
  renderApp()
}

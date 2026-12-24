import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/wide-shell.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { installErrorReporting } from './lib/errorReport.ts'
import { firstPage } from './firstPage.ts'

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

void Promise.resolve(firstPage(window.location.pathname)?.preload()).then(renderApp)

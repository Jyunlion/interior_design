import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/wide-shell.css'
import './styles/tablet-shell.css'
import './styles/hover-reveal.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { installErrorReporting } from './lib/errorReport.ts'
import { loadFirstPage } from './firstPage.ts'
import { whenIdle } from './lib/pageWork.ts'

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

const rotatesBetweenLayouts = Math.max(window.screen.width, window.screen.height) >= 1024

if (rotatesBetweenLayouts) {
  whenIdle(() => {
    import('./lib/keepPlace.ts').then(
      ({ keepPlaceOnRotation }) => keepPlaceOnRotation(),
      () => undefined,
    )
  })
}

void loadFirstPage(window.location.pathname).then(renderApp)

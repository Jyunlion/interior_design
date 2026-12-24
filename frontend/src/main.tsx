import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './styles/wide-shell.css'
import './styles/tablet-shell.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary.tsx'
import { installErrorReporting } from './lib/errorReport.ts'
import { firstPage } from './firstPage.ts'
import { whenIdle } from './lib/lazyPage.ts'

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

void Promise.resolve(firstPage(window.location.pathname)?.preload()).then(renderApp)

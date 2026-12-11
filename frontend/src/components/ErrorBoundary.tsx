import { Component, type ErrorInfo, type ReactNode } from 'react'
import { reportClientError } from '../lib/errorReport.ts'

type Props = { children: ReactNode }
type State = { failed: boolean }

class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    reportClientError('render', error, info.componentStack ?? '')
  }

  render() {
    if (!this.state.failed) {
      return this.props.children
    }
    return (
      <main className="page page--narrow" role="alert">
        <h1>畫面出了點問題</h1>
        <p>我們已自動記錄這個錯誤。請重新整理再試一次；如果一直發生，請直接 LINE 聯絡。</p>
        <button type="button" className="button button--primary button--block" onClick={() => window.location.reload()}>
          重新整理
        </button>
      </main>
    )
  }
}

export default ErrorBoundary

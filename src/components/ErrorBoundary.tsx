import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  hasError: boolean
  message: string
}

// Last-resort crash containment: without a boundary any render error unmounts
// the whole console to a white screen mid-submission. Keeps the failure
// visible and recoverable instead of silent.
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected error' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Archive console crash caught by boundary:', error, info.componentStack)
  }

  handleReload = () => {
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) return this.props.children
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-950 px-4">
        <div className="max-w-md w-full text-center bg-neutral-900 border border-neutral-800 rounded-2xl shadow-lg p-8">
          <h1 className="text-xl font-semibold text-neutral-100 mb-2">Something went wrong</h1>
          <p className="text-sm text-neutral-400 mb-2">
            The archive console hit an unexpected error. Nothing was lost — a submission in
            flight may need to be re-checked after reloading.
          </p>
          <p className="text-xs text-neutral-600 mb-6 font-mono break-all">{this.state.message}</p>
          <button
            onClick={this.handleReload}
            className="px-5 py-2.5 bg-sky-600 text-white rounded-lg font-medium hover:bg-sky-700 transition-colors"
          >
            Reload console
          </button>
        </div>
      </div>
    )
  }
}

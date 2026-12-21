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
      <main className="min-h-screen flex items-center justify-center bg-[#f4f8f6] px-4">
        <div className="max-w-md w-full text-center bg-white border border-[#d7e2de] rounded-2xl shadow-lg p-8">
          <h1 className="text-xl font-semibold text-[#172422] mb-2">Something went wrong</h1>
          <p className="text-sm text-[#52665f] mb-2">
            The archive console hit an unexpected error. Reload before retrying, and
            re-check whether any in-flight submission reached the archive.
          </p>
          <p className="text-xs text-[#52665f] mb-6 font-mono break-all">{this.state.message}</p>
          <button
            onClick={this.handleReload}
            className="px-5 py-2.5 bg-[#0d6865] text-white rounded-lg font-medium hover:bg-[#0a5754] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0d6865] focus-visible:ring-offset-2"
          >
            Reload console
          </button>
        </div>
      </main>
    )
  }
}

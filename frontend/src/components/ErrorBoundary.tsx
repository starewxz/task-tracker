import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from './ui/Button'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

// Must be a class component — React only supports error boundaries via
// getDerivedStateFromError/componentDidCatch, no hook equivalent exists.
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Logged for local/dev visibility only — never rendered to the user.
    console.error('Unhandled UI error:', error, info.componentStack)
  }

  private handleReload = () => {
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      return (
        <main
          style={{
            maxWidth: 480,
            margin: '96px auto',
            padding: '0 16px',
            textAlign: 'center',
          }}
        >
          <h1>Something went wrong</h1>
          <p style={{ color: 'var(--color-text-muted)' }}>
            An unexpected error occurred. Reloading the page usually fixes this.
          </p>
          <Button type="button" onClick={this.handleReload}>
            Reload page
          </Button>
        </main>
      )
    }

    return this.props.children
  }
}

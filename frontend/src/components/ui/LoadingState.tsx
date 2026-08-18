interface LoadingStateProps {
  label?: string
}

export function LoadingState({ label = 'Loading…' }: LoadingStateProps) {
  return (
    <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 24, color: 'var(--color-text-muted)' }}>
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

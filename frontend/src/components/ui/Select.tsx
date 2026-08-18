import type { SelectHTMLAttributes } from 'react'

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string
  error?: string
}

export function Select({ label, error, id, children, ...props }: SelectProps) {
  const fieldId = id ?? props.name
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12 }}>
      <label htmlFor={fieldId} style={{ fontSize: 14, fontWeight: 500 }}>
        {label}
      </label>
      <select
        id={fieldId}
        style={{
          padding: '8px 10px',
          borderRadius: 6,
          border: `1px solid ${error ? 'var(--color-danger)' : 'var(--color-border)'}`,
          background: 'var(--color-surface)',
          color: 'var(--color-text)',
        }}
        {...props}
      >
        {children}
      </select>
      {error && <span style={{ color: 'var(--color-danger)', fontSize: 13 }}>{error}</span>}
    </div>
  )
}

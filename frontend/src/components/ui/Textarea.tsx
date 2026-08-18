import type { TextareaHTMLAttributes } from 'react'

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string
  error?: string
}

export function Textarea({ label, error, id, ...props }: TextareaProps) {
  const fieldId = id ?? props.name
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12 }}>
      <label htmlFor={fieldId} style={{ fontSize: 14, fontWeight: 500 }}>
        {label}
      </label>
      <textarea
        id={fieldId}
        rows={3}
        style={{
          padding: '8px 10px',
          borderRadius: 6,
          border: `1px solid ${error ? 'var(--color-danger)' : 'var(--color-border)'}`,
          background: 'var(--color-surface)',
          color: 'var(--color-text)',
          resize: 'vertical',
        }}
        {...props}
      />
      {error && <span style={{ color: 'var(--color-danger)', fontSize: 13 }}>{error}</span>}
    </div>
  )
}

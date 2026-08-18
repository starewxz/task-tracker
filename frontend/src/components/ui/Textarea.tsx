import type { TextareaHTMLAttributes } from 'react'

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string
  error?: string
}

export function Textarea({ label, error, id, className, ...props }: TextareaProps) {
  const fieldId = id ?? props.name
  return (
    <div className="field">
      <label htmlFor={fieldId} className="field__label">
        {label}
      </label>
      <textarea
        id={fieldId}
        rows={3}
        className={`field__control${error ? ' field__control--error' : ''}${className ? ` ${className}` : ''}`}
        aria-invalid={error ? true : undefined}
        {...props}
      />
      {error && <span className="field__error">{error}</span>}
    </div>
  )
}

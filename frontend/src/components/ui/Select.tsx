import type { SelectHTMLAttributes } from 'react'

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string
  error?: string
}

export function Select({ label, error, id, className, children, ...props }: SelectProps) {
  const fieldId = id ?? props.name
  return (
    <div className="field">
      <label htmlFor={fieldId} className="field__label">
        {label}
      </label>
      <select
        id={fieldId}
        className={`field__control${error ? ' field__control--error' : ''}${className ? ` ${className}` : ''}`}
        aria-invalid={error ? true : undefined}
        {...props}
      >
        {children}
      </select>
      {error && <span className="field__error">{error}</span>}
    </div>
  )
}

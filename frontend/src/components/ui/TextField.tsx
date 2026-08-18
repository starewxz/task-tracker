import type { InputHTMLAttributes } from 'react'

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  error?: string
}

export function TextField({ label, error, id, className, ...props }: TextFieldProps) {
  const fieldId = id ?? props.name
  return (
    <div className="field">
      <label htmlFor={fieldId} className="field__label">
        {label}
      </label>
      <input
        id={fieldId}
        className={`field__control${error ? ' field__control--error' : ''}${className ? ` ${className}` : ''}`}
        aria-invalid={error ? true : undefined}
        {...props}
      />
      {error && <span className="field__error">{error}</span>}
    </div>
  )
}

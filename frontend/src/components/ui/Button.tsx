import type { ButtonHTMLAttributes } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement>

export function Button({ style, ...props }: ButtonProps) {
  return (
    <button
      style={{
        padding: '10px 16px',
        borderRadius: 6,
        border: 'none',
        background: 'var(--color-accent)',
        color: '#fff',
        fontWeight: 600,
        ...style,
      }}
      {...props}
    />
  )
}

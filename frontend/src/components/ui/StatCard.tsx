interface StatCardProps {
  label: string
  value: string | number
  note?: string
}

export function StatCard({ label, value, note }: StatCardProps) {
  return (
    <div
      style={{
        padding: 16,
        borderRadius: 8,
        border: '1px solid var(--color-border)',
        background: 'var(--color-surface)',
      }}
    >
      <p style={{ margin: 0, fontSize: 13, color: 'var(--color-text-muted)' }}>{label}</p>
      <p style={{ margin: '4px 0 0', fontSize: 28, fontWeight: 700 }}>{value}</p>
      {note && <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--color-text-muted)' }}>{note}</p>}
    </div>
  )
}

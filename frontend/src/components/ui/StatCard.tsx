interface StatCardProps {
  label: string
  value: string | number
  note?: string
  variant?: 'default' | 'accent' | 'warning' | 'success'
}

export function StatCard({ label, value, note, variant = 'default' }: StatCardProps) {
  const classes = ['stat-card', variant !== 'default' && `stat-card--${variant}`].filter(Boolean).join(' ')

  return (
    <div className={classes}>
      <p className="stat-card__label">{label}</p>
      <p className="stat-card__value">{value}</p>
      {note && <p className="stat-card__note">{note}</p>}
    </div>
  )
}

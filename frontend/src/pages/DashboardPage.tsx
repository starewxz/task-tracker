import { useQuery } from '@tanstack/react-query'
import { listWorkspaces } from '../api/workspaces.api'
import { ErrorState } from '../components/ui/ErrorState'
import { LoadingState } from '../components/ui/LoadingState'
import { StatCard } from '../components/ui/StatCard'
import { useAuth } from '../hooks/useAuth'
import { getErrorMessage } from '../lib/getErrorMessage'

export function DashboardPage() {
  const { user } = useAuth()

  // Workspace count comes from a real API call — GET /workspaces already
  // returns every workspace the user owns or is a member of, so no extra
  // endpoint is needed. There is no equivalent "all my projects across every
  // workspace" endpoint yet (projects are only listable per-workspace), so
  // the project count is a placeholder until that stage exists.
  const workspacesQuery = useQuery({ queryKey: ['workspaces'], queryFn: listWorkspaces })

  return (
    <div>
      <h1 style={{ marginTop: 0 }}>Welcome back{user ? `, ${user.name}` : ''}</h1>

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
          gap: 16,
          margin: '24px 0',
        }}
      >
        {workspacesQuery.isPending && <LoadingState label="Loading your workspaces…" />}
        {workspacesQuery.isError && (
          <ErrorState
            message={getErrorMessage(workspacesQuery.error)}
            onRetry={() => workspacesQuery.refetch()}
          />
        )}
        {workspacesQuery.isSuccess && (
          <StatCard label="Workspaces" value={workspacesQuery.data.length} />
        )}
        <StatCard label="Projects" value="—" note="Coming in a later stage" />
      </section>

      <p style={{ color: 'var(--color-text-muted)' }}>
        Workspaces, projects, and tasks will appear here in a later stage.
      </p>
    </div>
  )
}

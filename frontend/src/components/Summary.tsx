import { Link } from 'react-router'
import { useApi } from '../api'
import { severities } from '../severities'
import ErrorMessage from './ErrorMessage'

// Such as { High: 2, Medium: 1 }, without the zeros
type Counts = Record<string, number>

type SummaryData = {
  severities: Counts
  categories: Counts
}

// Counts the introduced findings. Partial means some analyzers failed.
// Clicking a count filters the list to the findings it counted
function Summary({ analysisId, partial }: { analysisId: number; partial: boolean }) {
  // Null for analyses from before findings were matched
  const {
    data: summary,
    error,
    retry,
  } = useApi<SummaryData | null>(`/analyses/${analysisId}/summary`)

  if (error) {
    return (
      <div className="px-5">
        <ErrorMessage error={error} onRetry={retry} />
      </div>
    )
  }
  if (!summary) return null

  const total = Object.values(summary.severities).reduce((sum, count) => sum + count, 0)

  return (
    <div className="shrink-0 space-y-3 px-5 pb-5">
      <div className="grid grid-cols-4 gap-3 sm:grid-cols-[1.3fr_repeat(4,1fr)]">
        <p className="col-span-4 rounded-xl bg-brand px-4 py-3.5 text-white sm:col-span-1">
          <span className="text-3xl leading-none font-semibold sm:block">{total}</span>{' '}
          <span className="text-sm font-medium sm:mt-2 sm:block">introduced</span>
        </p>
        {severities.map(({ name, dot, tint }) => {
          const count = summary.severities[name] ?? 0
          const text = (
            <>
              <span className="block text-3xl leading-none font-semibold">{count}</span>{' '}
              <span className="mt-2 flex items-center gap-1.5 text-sm font-medium">
                <span className={`hidden size-2 shrink-0 rounded-full sm:block ${dot}`} />
                {name}
              </span>
            </>
          )
          if (count === 0) {
            return (
              <div key={name} className="rounded-xl bg-soft px-2.5 py-3.5 sm:px-4 text-muted">
                {text}
              </div>
            )
          }
          return (
            <Link
              key={name}
              to={`?severity=${name}&introduced=true`}
              className={`rounded-xl px-2.5 py-3.5 transition-shadow hover:ring-2 hover:ring-control sm:px-4 ${tint}`}
            >
              {text}
            </Link>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm empty:hidden">
        {Object.entries(summary.categories).map(([name, count]) => (
          <Link
            key={name}
            to={`?category=${name}&introduced=true`}
            className="rounded-lg bg-soft px-3 py-1.5 font-medium transition-colors hover:text-accent"
          >
            {count} {name}
          </Link>
        ))}
        {partial && (
          <p className="text-warning">
            Partial analysis: these counts may be too low.
          </p>
        )}
      </div>
    </div>
  )
}

export default Summary

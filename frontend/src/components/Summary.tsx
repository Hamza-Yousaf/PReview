import { Fragment } from 'react'
import { Link } from 'react-router'
import { useApi } from '../api'
import ErrorMessage from './ErrorMessage'

// Such as { High: 2, Medium: 1 }, without the zeros
type Counts = Record<string, number>

type SummaryData = {
  severities: Counts
  categories: Counts
}

// Clicking a count filters the list to the findings it counted
function CountLinks({ counts, filter }: { counts: Counts; filter: string }) {
  return Object.entries(counts).map(([name, count], index) => (
    <Fragment key={name}>
      {index > 0 && ', '}
      <Link to={`?${filter}=${name}&introduced=true`} className="hover:underline">
        {count} {name}
      </Link>
    </Fragment>
  ))
}

// Counts the introduced findings. Partial means some analyzers failed
function Summary({ analysisId, partial }: { analysisId: number; partial: boolean }) {
  // Null for analyses from before findings were matched
  const {
    data: summary,
    error,
    retry,
  } = useApi<SummaryData | null>(`/analyses/${analysisId}/summary`)

  if (error) return <ErrorMessage error={error} onRetry={retry} />
  if (!summary) return null

  return (
    <div className="mt-4 rounded border border-gray-200 px-4 py-3 dark:border-gray-700">
      <p className="text-lg font-semibold">
        {Object.keys(summary.severities).length === 0 && '0'}
        <CountLinks counts={summary.severities} filter="severity" /> introduced
      </p>
      <p className="text-sm">
        <CountLinks counts={summary.categories} filter="category" />
      </p>
      {partial && (
        <p className="mt-1 text-sm text-yellow-700 dark:text-yellow-400">
          Partial analysis: these counts may be too low.
        </p>
      )}
    </div>
  )
}

export default Summary

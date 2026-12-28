import { Link, useParams } from 'react-router'
import type { Analysis } from './AnalysisPanel'

function getCounts({ findings, introduced }: Analysis) {
  const total = `${findings} ${findings === 1 ? 'finding' : 'findings'}`
  return introduced === null ? total : `${total}, ${introduced} introduced`
}

// Lists the finished analyses of the pull request, newest first
function AnalysisHistory(props: {
  analyses: Analysis[]
  // The pull request's newest commit
  currentCommit: string
  // The analysis on the page
  openedId?: number
}) {
  const { analyses, currentCommit, openedId } = props
  const { owner, name, number } = useParams()

  return (
    <details className="mt-4">
      <summary className="cursor-pointer font-semibold">
        Past analyses ({analyses.length})
      </summary>
      <ul
        aria-label="Past analyses"
        className="mt-2 divide-y divide-gray-200 rounded border border-gray-200 dark:divide-gray-700 dark:border-gray-700"
      >
        {analyses.map((analysis) => (
          <li key={analysis.id} className="px-4 py-3">
            <Link
              to={`/repos/${owner}/${name}/pulls/${number}/analyses/${analysis.id}`}
              aria-current={analysis.id === openedId ? 'page' : undefined}
              className={
                analysis.id === openedId ? 'font-semibold underline' : 'hover:underline'
              }
            >
              {analysis.created_at
                ? new Date(analysis.created_at).toLocaleString()
                : 'Unknown date'}
            </Link>
            {analysis.head_commit !== currentCommit && <Outdated />}
            <p className="text-sm text-gray-600 dark:text-gray-400">
              <span className="capitalize">{analysis.status}</span> for commit{' '}
              {analysis.head_commit.slice(0, 7)}
              {/* The others have no findings to count */}
              {(analysis.status === 'completed' || analysis.status === 'partial') &&
                `, ${getCounts(analysis)}`}
            </p>
          </li>
        ))}
      </ul>
    </details>
  )
}

// For an analysis of an earlier commit
export function Outdated() {
  return (
    <span className="ml-2 text-sm text-yellow-700 dark:text-yellow-400">Outdated</span>
  )
}

export default AnalysisHistory

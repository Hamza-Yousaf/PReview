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
    <>
      <h3 className="mb-4 text-sm font-semibold">Past analyses ({analyses.length})</h3>
      <ul aria-label="Past analyses" className="text-sm">
        {analyses.map((analysis) => (
          // The before: and after: classes draw a timeline. The opened one is filled
          <li
            key={analysis.id}
            className={`relative pb-5 pl-6 before:absolute before:top-2 before:-bottom-2 before:left-[5px] before:w-0.5 before:bg-line after:absolute after:top-1 after:left-0 after:size-3 after:rounded-full after:border-2 after:border-accent last:pb-0 last:before:hidden ${
              analysis.id === openedId
                ? 'after:bg-accent'
                : 'after:bg-panel'
            }`}
          >
            <Link
              to={`/repos/${owner}/${name}/pulls/${number}/analyses/${analysis.id}`}
              aria-current={analysis.id === openedId ? 'page' : undefined}
              className="link font-medium aria-[current=page]:font-semibold aria-[current=page]:no-underline"
            >
              {analysis.created_at
                ? new Date(analysis.created_at).toLocaleString()
                : 'Unknown date'}
            </Link>
            {analysis.head_commit !== currentCommit && <Outdated />}
            <p className="mt-1 text-muted">
              <span className="capitalize">{analysis.status}</span> for commit{' '}
              {analysis.head_commit.slice(0, 7)}
              {/* The others have no findings to count */}
              {(analysis.status === 'completed' || analysis.status === 'partial') &&
                `, ${getCounts(analysis)}`}
            </p>
          </li>
        ))}
      </ul>
    </>
  )
}

// For an analysis of an earlier commit
export function Outdated() {
  return (
    <span className="ml-2 inline-block rounded-md bg-medium/15 px-1.5 text-xs leading-5 font-semibold text-warning">
      Outdated
    </span>
  )
}

export default AnalysisHistory

import { Link, useParams } from 'react-router'
import { useApi } from '../api'
import ErrorMessage from './ErrorMessage'
import { FindingList, type Finding } from './Findings'
import Icon from './Icon'

type ComparisonData = {
  previous_id: number
  previous_commit: string
  // Whether an analyzer failed in either analysis
  partial: boolean
  resolved: Finding[]
  remaining: Finding[]
  added: Finding[]
}

// Shows what changed since the previous analysis of the pull request
function Comparison(props: { analysisId: number; headCommit: string }) {
  const { analysisId, headCommit } = props
  const { owner, name, number } = useParams()
  // Null without a previous analysis, or if one is from before findings were matched
  const {
    data: comparison,
    error,
    retry,
  } = useApi<ComparisonData | null>(`/analyses/${analysisId}/comparison`)

  if (error) return <ErrorMessage error={error} onRetry={retry} />
  if (!comparison) return null

  const { previous_id, previous_commit, partial } = comparison
  const previousPath = `/repos/${owner}/${name}/pulls/${number}/analyses/${previous_id}`

  return (
    <div className="text-sm">
      <p className="mb-4 font-semibold">
        Since the{' '}
        <Link to={previousPath} className="link">
          previous analysis of commit {previous_commit.slice(0, 7)}
        </Link>
      </p>
      {partial && (
        <p className="mb-3 text-warning">
          At least one of these analyses is partial, so findings may be in the
          wrong group.
        </p>
      )}
      {/* Resolved findings are only in the previous commit */}
      <Group
        title="Resolved"
        color="bg-good"
        findings={comparison.resolved}
        headCommit={previous_commit}
      />
      <Group
        title="Remaining"
        color="bg-low"
        findings={comparison.remaining}
        headCommit={headCommit}
      />
      <Group
        title="Added"
        color="bg-high"
        findings={comparison.added}
        headCommit={headCommit}
      />
    </div>
  )
}

function Group(props: {
  title: string
  color: string
  findings: Finding[]
  headCommit: string
}) {
  const { title, color, findings, headCommit } = props

  return (
    <details className="group/part mt-2">
      <summary className="flex cursor-pointer items-center gap-2.5 rounded-lg bg-soft px-3 py-2 font-medium transition-colors hover:text-accent">
        {/* Empty groups don't need attention */}
        <span
          className={`size-2.5 rounded-full ${findings.length > 0 ? color : 'bg-control'}`}
        />
        <span>
          {title} ({findings.length})
        </span>
        <Icon
          name="chevron"
          className="ml-auto size-4 text-muted transition-transform group-open/part:rotate-90"
        />
      </summary>
      {findings.length > 0 ? (
        <FindingList findings={findings} headCommit={headCommit} />
      ) : (
        <p className="px-3 py-3 text-muted">None</p>
      )}
    </details>
  )
}

export default Comparison

import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { FindingList, type Finding } from './Findings'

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
  const [comparison, setComparison] = useState<ComparisonData | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadComparison() {
      try {
        const response = await fetch(
          `http://localhost:8000/analyses/${analysisId}/comparison`,
          { credentials: 'include' },
        )
        const data = await response.json()
        if (response.ok) {
          setComparison(data)
        } else {
          setError(data.detail)
        }
      } catch {
        setError('Could not load the comparison. Please try again.')
      }
    }
    loadComparison()
  }, [analysisId])

  if (error) return <p role="alert">{error}</p>
  if (!comparison) return null

  const { previous_id, previous_commit, partial } = comparison
  const previousPath = `/repos/${owner}/${name}/pulls/${number}/analyses/${previous_id}`

  return (
    <div className="mt-4 rounded border border-gray-200 px-4 py-3 dark:border-gray-700">
      <p className="font-semibold">
        Since the{' '}
        <Link to={previousPath} className="underline">
          previous analysis of commit {previous_commit.slice(0, 7)}
        </Link>
      </p>
      {partial && (
        <p className="mt-1 text-sm text-yellow-700 dark:text-yellow-400">
          At least one of these analyses is partial, so findings may be in the
          wrong group.
        </p>
      )}
      {/* Resolved findings are only in the previous commit */}
      <Group
        title="Resolved"
        findings={comparison.resolved}
        headCommit={previous_commit}
      />
      <Group
        title="Remaining"
        findings={comparison.remaining}
        headCommit={headCommit}
      />
      <Group title="Added" findings={comparison.added} headCommit={headCommit} />
    </div>
  )
}

function Group(props: { title: string; findings: Finding[]; headCommit: string }) {
  const { title, findings, headCommit } = props

  return (
    <details className="mt-2">
      <summary className="cursor-pointer">
        {title} ({findings.length})
      </summary>
      {findings.length > 0 ? (
        <FindingList findings={findings} headCommit={headCommit} />
      ) : (
        <p className="text-sm">None</p>
      )}
    </details>
  )
}

export default Comparison

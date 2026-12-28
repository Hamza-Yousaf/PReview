import { useEffect, useState } from 'react'

type Finding = {
  id: number
  severity: 'Critical' | 'High' | 'Medium' | 'Low'
  category: string
  message: string
  // From other rules that reported the same problem
  other_messages: string[]
  file: string
  start_line: number
  end_line: number
  // Null for analyses from before findings were matched
  introduced: boolean | null
  // Only dependency findings have these four
  package: string | null
  version: string | null
  // Also null when no version has a fix
  fixed_version: string | null
  advisory_url: string | null
}

const colors = {
  Critical: 'text-purple-700 dark:text-purple-400',
  High: 'text-red-700 dark:text-red-400',
  Medium: 'text-yellow-700 dark:text-yellow-400',
  Low: 'text-gray-600 dark:text-gray-400',
}

// Partial means some analyzers failed, so an empty list doesn't mean the code is clean
function Findings({ analysisId, partial }: { analysisId: number; partial: boolean }) {
  const [findings, setFindings] = useState<Finding[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadFindings() {
      try {
        const response = await fetch(
          `http://localhost:8000/analyses/${analysisId}/findings`,
          { credentials: 'include' },
        )
        const data = await response.json()
        if (response.ok) {
          setFindings(data.findings)
        } else {
          setError(data.detail)
        }
      } catch {
        setError('Could not load the findings. Please try again.')
      }
    }
    loadFindings()
  }, [analysisId])

  if (error) return <p role="alert">{error}</p>
  if (!findings) return <p>Loading findings...</p>
  if (findings.length === 0) {
    return (
      <p>
        {partial
          ? 'The other analyzers found no problems.'
          : 'The analysis found no problems.'}
      </p>
    )
  }

  if (findings.some((finding) => finding.introduced === null)) {
    return (
      <>
        <p className="mt-2 text-sm">
          Start a new analysis to see which problems this pull request introduced.
        </p>
        <FindingList findings={findings} />
      </>
    )
  }

  const introduced = findings.filter((finding) => finding.introduced)
  const existing = findings.filter((finding) => !finding.introduced)

  return (
    <>
      <h3 className="mt-4 font-semibold">Introduced ({introduced.length})</h3>
      {introduced.length > 0 ? (
        <FindingList findings={introduced} />
      ) : (
        <p>
          {partial
            ? 'The other analyzers found no introduced problems.'
            : 'This pull request introduced no problems.'}
        </p>
      )}
      {/* Closed until the user clicks the summary */}
      <details className="mt-4">
        <summary className="cursor-pointer font-semibold">
          Existing ({existing.length})
        </summary>
        {existing.length > 0 ? (
          <FindingList findings={existing} />
        ) : (
          <p>
            {partial
              ? 'The other analyzers found no existing problems.'
              : 'No existing problems remain in the changed files.'}
          </p>
        )}
      </details>
    </>
  )
}

function FindingList({ findings }: { findings: Finding[] }) {
  return (
    <ul className="mt-2 divide-y divide-gray-200 rounded border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
      {findings.map((finding) => (
        <li key={finding.id} className="px-4 py-3 break-words">
          <p className="text-sm">
            <span className={`font-semibold ${colors[finding.severity]}`}>
              {finding.severity}
            </span>{' '}
            {finding.category}
          </p>
          {finding.package && (
            <p className="font-semibold">
              {finding.package} {finding.version}
            </p>
          )}
          <p>{finding.message}</p>
          {finding.package && (
            <p className="text-sm">
              {finding.fixed_version
                ? `Fixed in ${finding.fixed_version}`
                : 'No fixed version is known'}
            </p>
          )}
          {finding.advisory_url && (
            <a
              href={finding.advisory_url}
              target="_blank"
              rel="noreferrer"
              className="text-sm underline"
            >
              View advisory
            </a>
          )}
          {finding.other_messages.length > 0 && (
            <details className="my-1 text-sm">
              <summary className="cursor-pointer">
                {finding.other_messages.length} more{' '}
                {finding.other_messages.length === 1 ? 'message' : 'messages'}
              </summary>
              <ul className="mt-1 list-disc space-y-1 pl-6">
                {finding.other_messages.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </details>
          )}
          <p className="font-mono text-sm text-gray-600 dark:text-gray-400">
            {finding.file}
            {/* A vulnerable package is not on a line */}
            {!finding.package && (
              <>
                :{finding.start_line}
                {finding.end_line > finding.start_line && `-${finding.end_line}`}
              </>
            )}
          </p>
        </li>
      ))}
    </ul>
  )
}

export default Findings

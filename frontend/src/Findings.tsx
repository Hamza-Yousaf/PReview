import { useEffect, useState } from 'react'

type Finding = {
  id: number
  severity: 'Critical' | 'High' | 'Medium' | 'Low'
  category: string
  message: string
  file: string
  start_line: number
  end_line: number
  // Null for analyses from before findings were matched
  introduced: boolean | null
}

const colors = {
  Critical: 'text-purple-700 dark:text-purple-400',
  High: 'text-red-700 dark:text-red-400',
  Medium: 'text-yellow-700 dark:text-yellow-400',
  Low: 'text-gray-600 dark:text-gray-400',
}

function Findings({ analysisId }: { analysisId: number }) {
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
  if (findings.length === 0) return <p>The analysis found no problems.</p>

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
        <p>This pull request introduced no problems.</p>
      )}
      {/* Closed until the user clicks the summary */}
      <details className="mt-4">
        <summary className="cursor-pointer font-semibold">
          Existing ({existing.length})
        </summary>
        {existing.length > 0 ? (
          <FindingList findings={existing} />
        ) : (
          <p>No existing problems remain in the changed files.</p>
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
          <p>{finding.message}</p>
          <p className="font-mono text-sm text-gray-600 dark:text-gray-400">
            {finding.file}:{finding.start_line}
          </p>
        </li>
      ))}
    </ul>
  )
}

export default Findings

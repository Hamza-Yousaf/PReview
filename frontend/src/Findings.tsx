import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import Filters from './Filters'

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

type Result = {
  // The filters these findings match
  query: string
  findings: Finding[]
  // Every file with findings, whatever the filters are
  files: string[]
}

// Partial means some analyzers failed, so an empty list doesn't mean the code is clean
function Findings({ analysisId, partial }: { analysisId: number; partial: boolean }) {
  const [searchParams] = useSearchParams()
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')

  // Only the filters, without anything else in the URL
  const filters = new URLSearchParams()
  for (const name of ['severity', 'category', 'file', 'introduced']) {
    const value = searchParams.get(name)
    if (value) filters.set(name, value)
  }
  const query = filters.toString()

  useEffect(() => {
    // Set when the filters change before the answer arrives
    let outdated = false

    async function loadFindings() {
      const url = `http://localhost:8000/analyses/${analysisId}/findings`
      try {
        const response = await fetch(query ? `${url}?${query}` : url, {
          credentials: 'include',
        })
        const data = await response.json()
        if (outdated) return
        if (response.ok) {
          setResult({ query, findings: data.findings, files: data.files })
          setError('')
        } else if (response.status === 422) {
          setError('The filters in the URL are not valid.')
        } else {
          setError(data.detail)
        }
      } catch {
        if (!outdated) setError('Could not load the findings. Please try again.')
      }
    }
    loadFindings()

    return () => {
      outdated = true
    }
  }, [analysisId, query])

  if (!result) {
    return error ? <p role="alert">{error}</p> : <p>Loading findings...</p>
  }
  if (result.files.length === 0) {
    return (
      <p>
        {partial
          ? 'The other analyzers found no problems.'
          : 'The analysis found no problems.'}
      </p>
    )
  }

  return (
    <>
      <Filters files={result.files} active={query !== ''} />
      {error ? (
        <p role="alert">{error}</p>
      ) : result.query !== query ? (
        <p className="mt-4">Loading findings...</p>
      ) : (
        <FindingGroups
          findings={result.findings}
          partial={partial}
          filtered={query !== ''}
          group={filters.get('introduced')}
        />
      )}
    </>
  )
}

function FindingGroups(props: {
  findings: Finding[]
  partial: boolean
  filtered: boolean
  // The value of the introduced filter
  group: string | null
}) {
  const { findings, partial, filtered, group } = props

  if (findings.length === 0) {
    return <p className="mt-4">No findings match these filters.</p>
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

  // An empty group only means there are no problems when nothing was filtered out
  let noIntroduced = 'This pull request introduced no problems.'
  let noExisting = 'No existing problems remain in the changed files.'
  if (filtered) {
    noIntroduced = 'No introduced findings match these filters.'
    noExisting = 'No existing findings match these filters.'
  } else if (partial) {
    noIntroduced = 'The other analyzers found no introduced problems.'
    noExisting = 'The other analyzers found no existing problems.'
  }

  return (
    <>
      {group !== 'false' && (
        <>
          <h3 className="mt-4 font-semibold">Introduced ({introduced.length})</h3>
          {introduced.length > 0 ? (
            <FindingList findings={introduced} />
          ) : (
            <p>{noIntroduced}</p>
          )}
        </>
      )}
      {group !== 'true' && (
        // Closed until the user clicks it, unless they filtered for this group
        <details className="mt-4" open={group === 'false'}>
          <summary className="cursor-pointer font-semibold">
            Existing ({existing.length})
          </summary>
          {existing.length > 0 ? (
            <FindingList findings={existing} />
          ) : (
            <p>{noExisting}</p>
          )}
        </details>
      )}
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

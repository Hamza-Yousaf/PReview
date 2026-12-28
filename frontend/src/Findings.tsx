import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import Filters from './Filters'
import FindingDetails from './FindingDetails'

export type Finding = {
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
  snippet: string
  // Null without a snippet, and for findings from before this was saved
  snippet_start: number | null
  // Only dependency findings have these five
  package: string | null
  version: string | null
  // Also null when no version has a fix
  fixed_version: string | null
  advisory_url: string | null
  // Written in Markdown
  advisory_details: string | null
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
function Findings(props: { analysisId: number; headCommit: string; partial: boolean }) {
  const { analysisId, headCommit, partial } = props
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
          headCommit={headCommit}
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
  headCommit: string
  partial: boolean
  filtered: boolean
  // The value of the introduced filter
  group: string | null
}) {
  const { findings, headCommit, partial, filtered, group } = props

  if (findings.length === 0) {
    return <p className="mt-4">No findings match these filters.</p>
  }

  if (findings.some((finding) => finding.introduced === null)) {
    return (
      <>
        <p className="mt-2 text-sm">
          Start a new analysis to see which problems this pull request introduced.
        </p>
        <FindingList findings={findings} headCommit={headCommit} />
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
            <FindingList findings={introduced} headCommit={headCommit} />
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
            <FindingList findings={existing} headCommit={headCommit} />
          ) : (
            <p>{noExisting}</p>
          )}
        </details>
      )}
    </>
  )
}

// The head commit is the one the findings were found in
export function FindingList(props: { findings: Finding[]; headCommit: string }) {
  return (
    <ul className="mt-2 divide-y divide-gray-200 rounded border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
      {props.findings.map((finding) => (
        <FindingItem
          key={finding.id}
          finding={finding}
          headCommit={props.headCommit}
        />
      ))}
    </ul>
  )
}

function FindingItem({ finding, headCommit }: { finding: Finding; headCommit: string }) {
  const [open, setOpen] = useState(false)

  let place = finding.file
  // A vulnerable package is not on a line
  if (!finding.package) {
    place += `:${finding.start_line}`
    if (finding.end_line > finding.start_line) place += `-${finding.end_line}`
  }

  return (
    <li className="px-4 py-3 break-words">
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
      <p className="font-mono text-sm text-gray-600 dark:text-gray-400">{place}</p>
      <button
        type="button"
        aria-expanded={open}
        // Tells the buttons apart in a screen reader. A lockfile can have many findings
        aria-label={`Details for ${finding.package ? finding.message : place}`}
        onClick={() => setOpen(!open)}
        className="cursor-pointer text-sm underline"
      >
        Details
      </button>
      {/* Only open details are rendered, so a long list stays fast */}
      {open && <FindingDetails finding={finding} headCommit={headCommit} />}
    </li>
  )
}

export default Findings

import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { useApi } from '../api'
import type { SeverityName } from '../severities'
import ErrorMessage from './ErrorMessage'
import Filters from './Filters'
import FindingDetails from './FindingDetails'
import Icon from './Icon'
import SeverityBadge from './SeverityBadge'

export type Finding = {
  id: number
  severity: SeverityName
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

type Result = {
  findings: Finding[]
  // Every file with findings, whatever the filters are
  files: string[]
}

// Partial means some analyzers failed, so an empty list doesn't mean the code is clean
function Findings(props: { analysisId: number; headCommit: string; partial: boolean }) {
  const { analysisId, headCommit, partial } = props
  const [searchParams] = useSearchParams()

  // Only the filters, without anything else in the URL
  const filters = new URLSearchParams()
  for (const name of ['severity', 'category', 'file', 'introduced']) {
    const value = searchParams.get(name)
    if (value) filters.set(name, value)
  }
  const query = filters.toString()

  const path = `/analyses/${analysisId}/findings`
  const {
    data: result,
    error,
    loading,
    retry,
  } = useApi<Result>(query ? `${path}?${query}` : path)

  function errorMessage() {
    if (!error) return null
    // A filter in the URL has a value that doesn't exist
    if (error.status === 422) {
      return <p role="alert">The filters in the URL are not valid.</p>
    }
    return <ErrorMessage error={error} onRetry={retry} />
  }

  if (!result) return errorMessage() ?? <p className="p-5">Loading findings...</p>
  if (result.files.length === 0) {
    return (
      <p className="px-5 pt-2 pb-5 text-lg font-semibold">
        {partial
          ? 'The other analyzers found no problems.'
          : 'The analysis found no problems.'}
      </p>
    )
  }

  return (
    <div className="flex flex-col xl:min-h-0 xl:flex-1">
      <Filters files={result.files} active={query !== ''} />
      <div className="border-t border-line pb-2 xl:min-h-0 xl:flex-1 xl:overflow-y-auto">
        {error ? (
          errorMessage()
        ) : loading ? (
          <p className="p-5">Loading findings...</p>
        ) : (
          <FindingGroups
            findings={result.findings}
            headCommit={headCommit}
            partial={partial}
            filtered={query !== ''}
            group={filters.get('introduced')}
          />
        )}
      </div>
    </div>
  )
}

// The names of the groups stay in view while their findings scroll
const groupStyle = 'sticky top-0 z-10 block bg-panel px-5 py-3 text-sm font-semibold'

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
    return <p className="p-5">No findings match these filters.</p>
  }

  if (findings.some((finding) => finding.introduced === null)) {
    return (
      <>
        <p className="px-5 pt-5 text-sm text-muted">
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
          <h3 className={groupStyle}>
            <span className="block rounded-lg bg-accent/12 px-4 py-2">
              Introduced ({introduced.length})
            </span>
          </h3>
          {introduced.length > 0 ? (
            <FindingList findings={introduced} headCommit={headCommit} />
          ) : (
            <p className="px-9 py-4 text-sm text-muted">{noIntroduced}</p>
          )}
        </>
      )}
      {group !== 'true' && (
        // Closed until the user clicks it, unless they filtered for this group
        <details open={group === 'false'} className="group/existing">
          <summary className={`cursor-pointer -outline-offset-2 ${groupStyle}`}>
            <span className="flex items-center justify-between rounded-lg bg-soft px-4 py-2 transition-colors hover:text-accent">
              Existing ({existing.length})
              <Icon
                name="chevron"
                className="size-4 text-muted transition-transform group-open/existing:rotate-90"
              />
            </span>
          </summary>
          {existing.length > 0 ? (
            <FindingList findings={existing} headCommit={headCommit} />
          ) : (
            <p className="px-9 py-4 text-sm text-muted">{noExisting}</p>
          )}
        </details>
      )}
    </>
  )
}

// The head commit is the one the findings were found in
export function FindingList(props: { findings: Finding[]; headCommit: string }) {
  return (
    <ul className="divide-y divide-line">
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
    // The layout depends on the width of the list, which is narrow in a comparison
    <li className="@container mx-5 py-5 text-sm break-words">
      <div className="grid items-start gap-x-5 gap-y-3 @lg:grid-cols-[6.5rem_minmax(0,1fr)_auto] @lg:px-4">
        <p className="flex items-center gap-2 @lg:block">
          <SeverityBadge severity={finding.severity} />{' '}
          <span className="text-muted @lg:mt-2 @lg:block">
            {finding.category}
          </span>
        </p>
        <div className="min-w-0 space-y-1.5">
          {finding.package && (
            <p className="text-base font-semibold">
              {finding.package} {finding.version}
            </p>
          )}
          {/* Long messages are cut off until the details are opened */}
          <p className={`text-[0.9375rem] leading-relaxed ${open ? '' : 'line-clamp-2'}`}>
            {finding.message}
          </p>
          {finding.package && (
            <p className="font-medium">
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
              className="link inline-block"
            >
              View advisory
            </a>
          )}
          <p className="font-mono text-xs text-muted">{place}</p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          // Tells the buttons apart in a screen reader. A lockfile can have many findings
          aria-label={`Details for ${finding.package ? finding.message : place}`}
          onClick={() => setOpen(!open)}
          className="small-button justify-self-start aria-expanded:border-transparent aria-expanded:bg-accent/12 aria-expanded:text-accent"
        >
          Details
        </button>
      </div>
      {/* Only open details are rendered, so a long list stays fast */}
      {open && (
        <div className="@lg:px-4">
          <FindingDetails finding={finding} headCommit={headCommit} />
        </div>
      )}
    </li>
  )
}

export default Findings

import { useState } from 'react'
import { useParams } from 'react-router'
import AnalysisPanel from '../components/AnalysisPanel'
import { useApi } from '../api'
import ChangedFiles from '../components/ChangedFiles'
import ErrorMessage from '../components/ErrorMessage'
import Icon from '../components/Icon'
import MarkdownText from '../components/MarkdownText'
import Panel from '../components/Panel'
import PullStatus, { type Status } from '../components/PullStatus'

type Commit = {
  sha: string
  message: string
  author: string
  url: string
}

type Pull = {
  number: number
  title: string
  description: string | null
  author: string
  branch: string
  base_branch: string
  status: Status
  url: string
  head_commit: string
  commits: Commit[]
}

function PullPage() {
  const { owner, name, number } = useParams()
  const {
    data: pull,
    error,
    retry,
  } = useApi<Pull>(`/repos/${owner}/${name}/pulls/${number}`)
  // The number in the URL is not a number
  const invalid = error?.status === 422

  if (invalid) {
    return (
      <p role="alert" className="p-2">
        Pull request not found.
      </p>
    )
  }
  if (error) {
    return (
      <div className="p-2">
        <ErrorMessage error={error} onRetry={retry} />
      </div>
    )
  }
  if (!pull) return <p className="p-2">Loading...</p>
  return <Workspace pull={pull} />
}

const panes = [
  { name: 'analysis', label: 'Analysis' },
  { name: 'files', label: 'Files' },
  { name: 'history', label: 'History' },
  { name: 'pull', label: 'Pull request' },
]

// Large screens show every part side by side. Smaller ones show the chosen one.
// Each part reads data-pane with group-data-[pane=...] to know if it is chosen
function Workspace({ pull }: { pull: Pull }) {
  const [pane, setPane] = useState('analysis')

  return (
    <div data-pane={pane} className="group flex h-full flex-col gap-4">
      <div className="panel flex shrink-0 gap-1 p-1 xl:hidden">
        {panes.map(({ name, label }) => (
          <button
            key={name}
            type="button"
            aria-pressed={pane === name}
            onClick={() => setPane(name)}
            className="flex-1 cursor-pointer rounded-xl px-1 py-2 text-sm whitespace-nowrap text-muted transition-colors hover:text-ink aria-pressed:bg-accent/12 aria-pressed:font-semibold aria-pressed:text-accent"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 xl:grid xl:gap-4 xl:grid-cols-[19rem_minmax(0,3fr)_minmax(0,2fr)] xl:grid-rows-[minmax(0,1fr)_minmax(0,1fr)]">
        <PullInfo pull={pull} />
        <AnalysisPanel headCommit={pull.head_commit} />
        <Panel
          title="Changed files"
          icon="file"
          className="hidden h-full group-data-[pane=files]:flex xl:col-start-3 xl:row-start-1 xl:flex xl:min-h-0"
        >
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ChangedFiles />
          </div>
        </Panel>
      </div>
    </div>
  )
}

// What the pull request says about itself on GitHub
function PullInfo({ pull }: { pull: Pull }) {
  return (
    <aside className="hidden h-full flex-col gap-4 overflow-y-auto group-data-[pane=pull]:flex xl:row-span-2 xl:flex xl:min-h-0">
      <div className="panel shrink-0 p-5">
        <PullStatus status={pull.status} />
        <h1 className="mt-3 text-xl leading-snug font-semibold text-balance break-words">
          {pull.title}
        </h1>
        <p className="mt-1.5 text-sm text-muted">
          #{pull.number} by {pull.author}
        </p>
        <p className="mt-4 flex flex-wrap items-center gap-2 font-mono text-xs">
          <span className="rounded-md bg-soft px-2 py-1 break-all">{pull.branch}</span>
          <span className="sr-only">into</span>
          <span aria-hidden="true" className="text-muted">
            →
          </span>
          <span className="rounded-md bg-soft px-2 py-1 break-all">{pull.base_branch}</span>
        </p>
        <a href={pull.url} className="link mt-4 inline-flex items-center gap-2 text-sm">
          View on GitHub
          <Icon name="external" />
        </a>
      </div>

      <Panel title="Description" icon="text" className="flex min-h-40 flex-1">
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 text-sm leading-relaxed">
          {pull.description ? (
            <MarkdownText text={pull.description} />
          ) : (
            <p className="text-muted">No description.</p>
          )}
        </div>
      </Panel>

      <Panel title="Commits" icon="commit" className="flex max-h-[35%] min-h-32 shrink-0">
        <ul className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 text-sm">
          {pull.commits.map((commit) => (
            // The before: and after: classes draw the line and the dot of the commit
            <li
              key={commit.sha}
              className="relative pb-4 pl-6 break-words before:absolute before:top-2 before:-bottom-2 before:left-[5px] before:w-0.5 before:bg-line after:absolute after:top-1 after:left-0 after:size-3 after:rounded-full after:border-2 after:border-accent after:bg-panel last:pb-0 last:before:hidden"
            >
              <a href={commit.url} className="font-medium hover:text-accent">
                {commit.message}
              </a>
              <p className="mt-0.5 font-mono text-xs text-muted">
                {commit.sha.slice(0, 7)} by {commit.author}
              </p>
            </li>
          ))}
        </ul>
      </Panel>
    </aside>
  )
}

export default PullPage

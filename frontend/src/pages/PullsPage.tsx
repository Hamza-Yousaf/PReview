import { Link, useParams, useSearchParams } from 'react-router'
import { useApi } from '../api'
import ErrorMessage from '../components/ErrorMessage'
import Panel from '../components/Panel'
import PullStatus, { type Status } from '../components/PullStatus'
import Rail from '../components/Rail'
import TrendChart from '../components/TrendChart'

type Pull = {
  number: number
  title: string
  author: string
  branch: string
  status: Status
  updated_at: string
}

function PullsPage() {
  const { owner, name } = useParams()
  const [searchParams] = useSearchParams()
  const state = searchParams.get('state') === 'closed' ? 'closed' : 'open'
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1') || 1)
  const path = `/repos/${owner}/${name}/pulls?state=${state}&page=${page}`

  return (
    <div className="flex h-full flex-col gap-4 lg:flex-row">
      <Rail>
        <h1 className="text-2xl font-semibold text-balance break-words">
          {owner}/{name}
        </h1>
        <p className="mt-2 text-muted">Choose a pull request to analyze it.</p>
        <nav aria-label="Pull requests" className="mt-5 flex gap-1 lg:mt-6 lg:flex-col">
          <FilterLink to="?state=open" label="Open" selected={state === 'open'} />
          <FilterLink
            to="?state=closed"
            label="Merged and closed"
            selected={state === 'closed'}
          />
        </nav>
      </Rail>
      {/* The chart is on the right of the list when there is room, and below it otherwise */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto xl:flex-row-reverse xl:overflow-hidden">
        <TrendChart />
        {/* A new key starts the list again when the filter or page changes */}
        <PullList key={path} path={path} state={state} page={page} />
      </div>
    </div>
  )
}

function FilterLink(props: { to: string; label: string; selected: boolean }) {
  return (
    <Link
      to={props.to}
      aria-current={props.selected ? 'page' : undefined}
      className="rounded-lg px-3 py-2 text-muted transition-colors hover:bg-soft hover:text-ink aria-[current=page]:bg-accent/12 aria-[current=page]:font-semibold aria-[current=page]:text-accent"
    >
      {props.label}
    </Link>
  )
}

function PullList({ path, state, page }: { path: string; state: string; page: number }) {
  const { data, error, retry } = useApi<{ pulls: Pull[]; has_next: boolean }>(path)

  if (error) {
    return (
      <div className="panel flex-1 px-5 py-3">
        <ErrorMessage error={error} onRetry={retry} />
      </div>
    )
  }
  if (!data) return <p className="panel flex-1 p-5 text-muted">Loading...</p>

  const { pulls, has_next } = data

  return (
    <Panel title="Pull requests" icon="branch" className="flex min-w-0 shrink-0 grow xl:min-h-0 xl:flex-1">
      {pulls.length === 0 ? (
        <p className="flex-1 px-5 pb-5 text-muted">No pull requests found.</p>
      ) : (
        <ul className="flex-1 divide-y divide-line border-t border-line xl:min-h-0 xl:overflow-y-auto">
          {pulls.map((pull) => (
            <li
              key={pull.number}
              className="relative flex gap-4 px-5 py-4.5 transition-colors hover:bg-soft"
            >
              <span className="w-10 shrink-0 pt-0.5 font-mono text-sm text-muted">
                #{pull.number}
              </span>
              <div className="min-w-0 flex-1">
                {/* The after: classes stretch the link over the whole row */}
                <Link
                  to={`pulls/${pull.number}`}
                  className="font-semibold break-words -outline-offset-2 after:absolute after:inset-0"
                >
                  {pull.title}
                </Link>
                <p className="mt-1 text-sm break-words text-muted">
                  by {pull.author} from {pull.branch}, updated{' '}
                  {new Date(pull.updated_at).toLocaleDateString()}
                </p>
              </div>
              <div>
                <PullStatus status={pull.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || has_next) && (
        <div className="flex shrink-0 gap-2 border-t border-line px-5 py-4">
          {page > 1 && (
            <Link to={`?state=${state}&page=${page - 1}`} className="small-button">
              Previous
            </Link>
          )}
          {has_next && (
            <Link to={`?state=${state}&page=${page + 1}`} className="small-button">
              Next
            </Link>
          )}
        </div>
      )}
    </Panel>
  )
}

export default PullsPage

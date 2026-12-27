import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'

type Pull = {
  number: number
  title: string
  author: string
  branch: string
  status: 'open' | 'merged' | 'closed'
  updated_at: string
}

const statusColors = {
  open: 'text-green-700 dark:text-green-400',
  merged: 'text-purple-700 dark:text-purple-400',
  closed: 'text-red-700 dark:text-red-400',
}

function PullsPage() {
  const { owner, name } = useParams()
  const [searchParams] = useSearchParams()
  const state = searchParams.get('state') === 'closed' ? 'closed' : 'open'
  const page = Math.max(1, parseInt(searchParams.get('page') ?? '1') || 1)
  const path = `/repos/${owner}/${name}/pulls?state=${state}&page=${page}`

  return (
    <>
      <Link to="/" className="text-sm underline">
        All repositories
      </Link>
      <h1 className="my-4 text-2xl font-semibold">
        {owner}/{name}
      </h1>
      <nav className="mb-4 flex gap-4">
        <FilterLink to="?state=open" label="Open" selected={state === 'open'} />
        <FilterLink
          to="?state=closed"
          label="Merged and closed"
          selected={state === 'closed'}
        />
      </nav>
      {/* A new key starts the list again when the filter or page changes */}
      <PullList key={path} path={path} state={state} page={page} />
    </>
  )
}

function FilterLink(props: { to: string; label: string; selected: boolean }) {
  return (
    <Link
      to={props.to}
      aria-current={props.selected ? 'page' : undefined}
      className={props.selected ? 'font-semibold underline' : 'hover:underline'}
    >
      {props.label}
    </Link>
  )
}

function PullList({ path, state, page }: { path: string; state: string; page: number }) {
  const [pulls, setPulls] = useState<Pull[] | null>(null)
  const [hasNext, setHasNext] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadPulls() {
      try {
        const response = await fetch(`http://localhost:8000${path}`, {
          credentials: 'include',
        })
        const data = await response.json()
        if (response.ok) {
          setPulls(data.pulls)
          setHasNext(data.has_next)
        } else {
          setError(data.detail)
        }
      } catch {
        setError('Could not load the pull requests. Please try again.')
      }
    }
    loadPulls()
  }, [path])

  if (error) return <p role="alert">{error}</p>
  if (!pulls) return <p>Loading...</p>

  return (
    <>
      {pulls.length === 0 ? (
        <p>No pull requests found.</p>
      ) : (
        <ul className="divide-y divide-gray-200 rounded border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
          {pulls.map((pull) => (
            <li key={pull.number} className="px-4 py-3">
              <div className="flex justify-between gap-4">
                <span>{pull.title}</span>
                <span className={`text-sm capitalize ${statusColors[pull.status]}`}>
                  {pull.status}
                </span>
              </div>
              <p className="text-sm break-words text-gray-600 dark:text-gray-400">
                #{pull.number} by {pull.author} from {pull.branch}, updated{' '}
                {new Date(pull.updated_at).toLocaleDateString()}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 flex gap-4">
        {page > 1 && (
          <Link to={`?state=${state}&page=${page - 1}`} className="underline">
            Previous
          </Link>
        )}
        {hasNext && (
          <Link to={`?state=${state}&page=${page + 1}`} className="underline">
            Next
          </Link>
        )}
      </div>
    </>
  )
}

export default PullsPage

import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useApi } from '../api'
import ErrorMessage from '../components/ErrorMessage'
import Icon from '../components/Icon'
import Rail from '../components/Rail'

type Repo = {
  full_name: string
  private: boolean
  // Null if nothing was ever pushed
  pushed_at: string | null
}

function ReposPage() {
  const { data, error, retry } = useApi<{ repos: Repo[]; install_url: string }>('/repos')
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState(searchParams.get('search') ?? '')

  const repos = data?.repos ?? []
  const matches = repos.filter((repo) =>
    repo.full_name.toLowerCase().includes(search.trim().toLowerCase()),
  )

  function changeSearch(value: string) {
    setSearch(value)
    // Keeps the search when the user opens a repository and goes back
    setSearchParams(value ? { search: value } : {}, { replace: true })
  }

  function status() {
    if (error) return ''
    if (!data) return 'Loading repositories...'
    if (repos.length === 0) {
      return "PReview can't read any repositories yet. Choose which ones to share on GitHub."
    }
    if (matches.length === 0) return 'No repositories match your search.'
    const total = repos.length === 1 ? '1 repository' : `${repos.length} repositories`
    return matches.length < repos.length ? `${matches.length} of ${total}` : total
  }

  const empty = data !== null && repos.length === 0

  return (
    <div className="flex h-full flex-col gap-4 lg:flex-row">
      <Rail>
        <h1 className="text-2xl font-semibold">Pick a repository</h1>
        <p className="mt-2 text-muted">
          Then choose a pull request to check before you merge it.
        </p>
        {!empty && (
          // The height is fixed so the page doesn't move when the search appears
          <div className="mt-5 h-11">
            {repos.length > 0 && (
              <input
                type="search"
                value={search}
                onChange={(event) => changeSearch(event.target.value)}
                placeholder="Search by name"
                aria-label="Search by name"
                className="size-full rounded-lg border border-control bg-panel px-3 transition-colors placeholder:text-muted hover:border-accent"
              />
            )}
          </div>
        )}
      </Rail>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex min-h-10 shrink-0 items-center justify-between gap-4 pb-3 pl-1 text-sm text-muted">
          {/* Always on the page, so screen readers announce when the text changes */}
          <p role="status">{status()}</p>
          {repos.length > 0 && (
            <a href={data?.install_url} className="small-button shrink-0">
              Manage on GitHub
            </a>
          )}
        </div>
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pt-1">
          {error && <ErrorMessage error={error} onRetry={retry} />}
          {data && empty && (
            <a href={data.install_url} className="main-button">
              Choose repositories
            </a>
          )}
          {matches.length > 0 && (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4">
              {matches.map((repo) => (
                <RepoItem key={repo.full_name} repo={repo} />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

// Such as "today", "yesterday" or "3 days ago"
function timeAgo(date: string) {
  const days = Math.round(
    (new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000,
  )
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (days > -30) return format.format(days, 'day')
  if (days > -365) return format.format(Math.ceil(days / 30), 'month')
  return format.format(Math.ceil(days / 365), 'year')
}

function RepoItem({ repo }: { repo: Repo }) {
  const [owner, name] = repo.full_name.split('/')

  return (
    <li>
      {/* The link fills the box, so all of it can be clicked */}
      <Link
        to={`/repos/${repo.full_name}`}
        className="panel group flex h-full min-h-38 flex-col p-5 transition-colors hover:border-accent"
      >
        <span className="text-sm text-muted">
          {owner}
        </span>
        <span className="mt-1 text-lg leading-snug font-semibold break-words transition-colors group-hover:text-accent">
          {name}
        </span>
        <span className="mt-auto flex items-center justify-between gap-3 pt-4 text-sm text-muted">
          {repo.pushed_at ? `Pushed ${timeAgo(repo.pushed_at)}` : 'Nothing pushed yet'}
          {repo.private && (
            <span className="flex items-center gap-1.5">
              <Icon name="lock" />
              Private
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}

export default ReposPage

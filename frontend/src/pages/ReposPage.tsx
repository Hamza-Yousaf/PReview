import { useState } from 'react'
import { Link } from 'react-router'
import { useApi } from '../api'
import ErrorMessage from '../components/ErrorMessage'

type Repo = {
  full_name: string
  private: boolean
}

function ReposPage() {
  const { data, error, retry } = useApi<{ repos: Repo[]; install_url: string }>('/repos')
  const [search, setSearch] = useState('')

  function content() {
    if (error) return <ErrorMessage error={error} onRetry={retry} />
    if (!data) return <p>Loading...</p>

    const { repos, install_url: installUrl } = data
    if (repos.length === 0) {
      return (
        <>
          <p className="mb-6">
            PReview can't read any repositories yet. Choose which ones to share on GitHub.
          </p>
          <a
            href={installUrl}
            className="rounded border border-gray-300 px-4 py-2 hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
          >
            Choose repositories
          </a>
        </>
      )
    }

    const matches = repos.filter((repo) =>
      repo.full_name.toLowerCase().includes(search.trim().toLowerCase()),
    )
    return (
      <>
        <a href={installUrl} className="mb-4 inline-block text-sm underline">
          Manage repositories
        </a>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name"
          aria-label="Search by name"
          className="mb-4 w-full rounded border border-gray-300 px-3 py-2 dark:border-gray-600"
        />
        {matches.length === 0 ? (
          <p>No repositories match your search.</p>
        ) : (
          <ul className="divide-y divide-gray-200 rounded border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
            {matches.map((repo) => (
              <li key={repo.full_name} className="flex justify-between px-4 py-3">
                <Link to={`/repos/${repo.full_name}`} className="hover:underline">
                  {repo.full_name}
                </Link>
                {repo.private && (
                  <span className="text-sm text-gray-600 dark:text-gray-400">Private</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </>
    )
  }

  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Repositories</h1>
      {content()}
    </>
  )
}

export default ReposPage

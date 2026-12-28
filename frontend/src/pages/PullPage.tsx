import { Link, useParams } from 'react-router'
import AnalysisPanel from '../components/AnalysisPanel'
import { useApi } from '../api'
import ChangedFiles from '../components/ChangedFiles'
import ErrorMessage from '../components/ErrorMessage'
import MarkdownText from '../components/MarkdownText'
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

  return (
    <>
      <Link to={`/repos/${owner}/${name}`} className="text-sm underline">
        {owner}/{name}
      </Link>
      {invalid && <p role="alert">Pull request not found.</p>}
      {error && !invalid && <ErrorMessage error={error} onRetry={retry} />}
      {!pull && !error && <p>Loading...</p>}
      {pull && <PullDetails pull={pull} />}
    </>
  )
}

function PullDetails({ pull }: { pull: Pull }) {
  return (
    <>
      <h1 className="mt-4 text-2xl font-semibold break-words">{pull.title}</h1>
      <p className="mt-1 text-sm break-words text-gray-600 dark:text-gray-400">
        <PullStatus status={pull.status} /> #{pull.number} by {pull.author} from{' '}
        {pull.branch} into {pull.base_branch}
      </p>
      <a href={pull.url} className="text-sm underline">
        View on GitHub
      </a>

      <h2 className="mt-6 mb-2 text-lg font-semibold">Analysis</h2>
      <AnalysisPanel headCommit={pull.head_commit} />

      <h2 className="mt-6 mb-2 text-lg font-semibold">Description</h2>
      {pull.description ? (
        <MarkdownText text={pull.description} />
      ) : (
        <p>No description.</p>
      )}

      <h2 className="mt-6 mb-2 text-lg font-semibold">Commits</h2>
      <ul className="divide-y divide-gray-200 rounded border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
        {pull.commits.map((commit) => (
          <li key={commit.sha} className="px-4 py-3 break-words">
            <a href={commit.url} className="hover:underline">
              {commit.message}
            </a>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {commit.sha.slice(0, 7)} by {commit.author}
            </p>
          </li>
        ))}
      </ul>

      <h2 className="mt-6 mb-2 text-lg font-semibold">Changed files</h2>
      <ChangedFiles />
    </>
  )
}

export default PullPage

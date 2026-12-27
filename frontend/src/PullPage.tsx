import { useEffect, useState } from 'react'
import Markdown from 'react-markdown'
import { Link, useParams } from 'react-router'
import remarkGfm from 'remark-gfm'
import AnalysisPanel from './AnalysisPanel'
import ChangedFiles from './ChangedFiles'
import PullStatus, { type Status } from './PullStatus'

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
  commits: Commit[]
}

function PullPage() {
  const { owner, name, number } = useParams()
  const [pull, setPull] = useState<Pull | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadPull() {
      try {
        const response = await fetch(
          `http://localhost:8000/repos/${owner}/${name}/pulls/${number}`,
          { credentials: 'include' },
        )
        const data = await response.json()
        if (response.ok) {
          setPull(data)
        } else if (response.status === 422) {
          // The number in the URL is not a number
          setError('Pull request not found.')
        } else {
          setError(data.detail)
        }
      } catch {
        setError('Could not load the pull request. Please try again.')
      }
    }
    loadPull()
  }, [owner, name, number])

  return (
    <>
      <Link to={`/repos/${owner}/${name}`} className="text-sm underline">
        {owner}/{name}
      </Link>
      {error && <p role="alert">{error}</p>}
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
      <AnalysisPanel />

      <h2 className="mt-6 mb-2 text-lg font-semibold">Description</h2>
      {pull.description ? <Description text={pull.description} /> : <p>No description.</p>}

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

function Description({ text }: { text: string }) {
  return (
    <div className="markdown">
      {/* Anyone can write a description, so HTML in it is never rendered */}
      <Markdown remarkPlugins={[remarkGfm]} skipHtml>
        {text}
      </Markdown>
    </div>
  )
}

export default PullPage

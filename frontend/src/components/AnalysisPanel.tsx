import { Fragment, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { request, type ApiError } from '../api'
import AnalysisHistory, { Outdated } from './AnalysisHistory'
import Comparison from './Comparison'
import ErrorMessage from './ErrorMessage'
import Findings from './Findings'
import Summary from './Summary'

export type Analysis = {
  id: number
  // Null for analyses from before this was saved
  created_at: string | null
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed'
  head_commit: string
  failed_analyzers: string[]
  // Why the analysis could not run. Null if it could
  error: string | null
  findings: number
  // Null for analyses from before findings were matched
  introduced: number | null
}

// The head commit is the pull request's newest one when the page was loaded
function AnalysisPanel({ headCommit }: { headCommit: string }) {
  // The analysis ID is only in the URL when a past analysis is opened
  const { owner, name, number, analysisId } = useParams()
  const navigate = useNavigate()
  // Newest first
  const [analyses, setAnalyses] = useState<Analysis[]>([])
  const [currentCommit, setCurrentCommit] = useState(headCommit)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [loadError, setLoadError] = useState<ApiError | null>(null)
  const [startError, setStartError] = useState<ApiError | null>(null)
  // Changing this loads the analyses again
  const [attempt, setAttempt] = useState(0)

  const pullPath = `/repos/${owner}/${name}/pulls/${number}`
  const path = `${pullPath}/analyses`
  const latest = analyses.at(0)
  const analysis = analysisId
    ? analyses.find(({ id }) => id === Number(analysisId))
    : latest
  // Only the latest one can still be running
  const active = latest?.status === 'queued' || latest?.status === 'running'
  // It joins the past analyses once it is done
  const past = active ? analyses.slice(1) : analyses

  useEffect(() => {
    async function loadAnalyses() {
      try {
        setAnalyses(await request<Analysis[]>(path))
        setLoadError(null)
      } catch (error) {
        setLoadError(error as ApiError)
      }
      setLoading(false)
    }
    loadAnalyses()

    // Keep asking until the analysis is done
    if (!active) return
    const timer = setInterval(loadAnalyses, 2000)
    return () => clearInterval(timer)
  }, [path, active, attempt])

  async function start() {
    setStarting(true)
    setStartError(null)
    try {
      const started = await request<Analysis>(path, { method: 'POST' })
      setAnalyses([started, ...analyses])
      // It may be newer than the one the page was loaded with
      setCurrentCommit(started.head_commit)
      // Leave the past analysis to show the new one
      if (analysisId) navigate(pullPath)
    } catch (error) {
      setStartError(error as ApiError)
    }
    setStarting(false)
  }

  return (
    <>
      <button
        type="button"
        onClick={start}
        disabled={loading || starting || active}
        className="cursor-pointer rounded border border-gray-300 px-3 py-1 hover:bg-gray-100 disabled:cursor-default disabled:opacity-50 dark:border-gray-600 dark:hover:bg-gray-800"
      >
        Start analysis
      </button>
      {analysis && (
        <p role="status" className="mt-2 text-sm">
          <span className="capitalize">{analysis.status}</span> for commit{' '}
          {analysis.head_commit.slice(0, 7)}
          {analysis.head_commit !== currentCommit && <Outdated />}
        </p>
      )}
      {analysisId && !analysis && !loading && !loadError && (
        <p role="alert">Analysis not found.</p>
      )}
      {analysisId && latest && analysis !== latest && (
        <Link to={pullPath} className="text-sm underline">
          View the latest analysis
        </Link>
      )}
      {loadError && (
        <ErrorMessage error={loadError} onRetry={() => setAttempt(attempt + 1)} />
      )}
      {startError && <ErrorMessage error={startError} onRetry={start} />}
      {analysis?.error && (
        <p role="alert" className="mt-2 text-sm">
          {analysis.error}
        </p>
      )}
      {past.length > 0 && (
        <AnalysisHistory
          analyses={past}
          currentCommit={currentCommit}
          openedId={analysis?.id}
        />
      )}
      {analysis && analysis.failed_analyzers.length > 0 && (
        <p role="alert" className="mt-2 text-sm">
          These analyzers failed, so their findings are missing:{' '}
          {analysis.failed_analyzers.join(', ')}. Start a new analysis to try again.
        </p>
      )}
      {(analysis?.status === 'completed' || analysis?.status === 'partial') && (
        // The key gives each analysis its own results instead of reusing the old ones
        <Fragment key={analysis.id}>
          <Summary analysisId={analysis.id} partial={analysis.status === 'partial'} />
          <Comparison analysisId={analysis.id} headCommit={analysis.head_commit} />
          <Findings
            analysisId={analysis.id}
            headCommit={analysis.head_commit}
            partial={analysis.status === 'partial'}
          />
        </Fragment>
      )}
    </>
  )
}

export default AnalysisPanel

import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { request, type ApiError } from '../api'
import AnalysisHistory, { Outdated } from './AnalysisHistory'
import Comparison from './Comparison'
import ErrorMessage from './ErrorMessage'
import Findings from './Findings'
import Panel from './Panel'
import ReadingCode from './ReadingCode'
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

  const finished = analysis?.status === 'completed' || analysis?.status === 'partial'

  return (
    <>
      <Panel
        title="Analysis"
        icon="analysis"
        className="hidden h-full overflow-y-auto group-data-[pane=analysis]:flex xl:row-span-2 xl:flex xl:min-h-0 xl:overflow-hidden"
        extra={
          <>
            {analysis && (
              <p role="status" className="text-sm text-muted">
                <span className="font-medium text-ink capitalize">{analysis.status}</span> for
                commit {analysis.head_commit.slice(0, 7)}
                {analysis.head_commit !== currentCommit && <Outdated />}
              </p>
            )}
            <button
              type="button"
              onClick={start}
              disabled={loading || starting || active}
              className="main-button ml-auto text-sm"
            >
              Start analysis
            </button>
          </>
        }
      >
        {/* Hidden when there is nothing to say */}
        <div className="mx-5 mb-4 shrink-0 space-y-2 rounded-xl bg-medium/12 px-4 py-3 text-sm empty:hidden">
          {analysisId && !analysis && !loading && !loadError && (
            <p role="alert">Analysis not found.</p>
          )}
          {analysisId && latest && analysis !== latest && (
            <Link to={pullPath} className="small-button">
              View the latest analysis
            </Link>
          )}
          {loadError && (
            <ErrorMessage error={loadError} onRetry={() => setAttempt(attempt + 1)} />
          )}
          {startError && <ErrorMessage error={startError} onRetry={start} />}
          {analysis?.error && <p role="alert">{analysis.error}</p>}
          {analysis && analysis.failed_analyzers.length > 0 && (
            <p role="alert">
              These analyzers failed, so their findings are missing:{' '}
              {analysis.failed_analyzers.join(', ')}. Start a new analysis to try again.
            </p>
          )}
        </div>

        {!loading && !loadError && analyses.length === 0 && (
          <p className="m-auto max-w-xs p-5 text-center text-muted">
            Start an analysis to see the problems in this pull request.
          </p>
        )}
        {active && analysis === latest && (
          <div className="m-auto max-w-xs p-5">
            <ReadingCode />
            <p className="mt-7 text-center text-muted">
              The findings appear here when the analysis is done.
            </p>
          </div>
        )}
        {analysis && finished && (
          // The key gives each analysis its own results instead of reusing the old ones
          <div key={analysis.id} className="flex flex-col xl:min-h-0 xl:flex-1">
            <Summary analysisId={analysis.id} partial={analysis.status === 'partial'} />
            <Findings
              analysisId={analysis.id}
              headCommit={analysis.head_commit}
              partial={analysis.status === 'partial'}
            />
          </div>
        )}
      </Panel>

      <Panel
        title="History"
        icon="history"
        className="hidden h-full group-data-[pane=history]:flex xl:col-start-3 xl:row-start-2 xl:flex xl:min-h-0"
      >
        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-5 pb-5">
          {analysis && finished && (
            <Comparison
              key={analysis.id}
              analysisId={analysis.id}
              headCommit={analysis.head_commit}
            />
          )}
          {past.length > 0 ? (
            <div>
              <AnalysisHistory
                analyses={past}
                currentCommit={currentCommit}
                openedId={analysis?.id}
              />
            </div>
          ) : (
            !loading && <p className="text-sm text-muted">Finished analyses appear here.</p>
          )}
        </div>
      </Panel>
    </>
  )
}

export default AnalysisPanel

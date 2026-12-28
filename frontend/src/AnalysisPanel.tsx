import { Fragment, useEffect, useState } from 'react'
import { useParams } from 'react-router'
import Findings from './Findings'
import Summary from './Summary'

type Analysis = {
  id: number
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed'
  head_commit: string
  failed_analyzers: string[]
}

function AnalysisPanel() {
  const { owner, name, number } = useParams()
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')

  const url = `http://localhost:8000/repos/${owner}/${name}/pulls/${number}/analyses`
  const active = analysis?.status === 'queued' || analysis?.status === 'running'

  useEffect(() => {
    async function loadLatest() {
      try {
        const response = await fetch(`${url}/latest`, { credentials: 'include' })
        const data = await response.json()
        if (response.ok) {
          setAnalysis(data)
          setError('')
        } else {
          setError(data.detail)
        }
      } catch {
        setError('Could not load the analysis status.')
      }
      setLoading(false)
    }
    loadLatest()

    // Keep asking until the analysis is done
    if (!active) return
    const timer = setInterval(loadLatest, 2000)
    return () => clearInterval(timer)
  }, [url, active])

  async function start() {
    setStarting(true)
    setError('')
    try {
      const response = await fetch(url, { method: 'POST', credentials: 'include' })
      const data = await response.json()
      if (response.ok) {
        setAnalysis(data)
      } else {
        setError(data.detail)
      }
    } catch {
      setError('Could not start the analysis. Please try again.')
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
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {analysis && analysis.failed_analyzers.length > 0 && (
        <p role="alert" className="mt-2 text-sm">
          These analyzers failed, so their findings are missing:{' '}
          {analysis.failed_analyzers.join(', ')}
        </p>
      )}
      {(analysis?.status === 'completed' || analysis?.status === 'partial') && (
        // The key gives each analysis its own results instead of reusing the old ones
        <Fragment key={analysis.id}>
          <Summary analysisId={analysis.id} partial={analysis.status === 'partial'} />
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

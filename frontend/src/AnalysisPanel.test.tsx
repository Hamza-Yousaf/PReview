import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AnalysisPanel from './AnalysisPanel'

const url = 'http://localhost:8000/repos/octocat/website/pulls/5/analyses'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function analysis(status: string, failed_analyzers: string[] = []) {
  return { id: 1, status, head_commit: 'abcdef1234567890', failed_analyzers }
}

const finding = {
  id: 1,
  severity: 'High',
  category: 'Security',
  message: 'User input in a query',
  file: 'main.py',
  start_line: 3,
  end_line: 3,
  introduced: true,
  other_messages: [],
}

// The latest analysis can be changed during a test
async function openPanel(api: {
  latest: object | null
  start?: () => Response
  findings?: object[]
  summary?: object
}) {
  const fetch = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(
    (url, options) => {
      if (options.method === 'POST') return Promise.resolve(api.start!())
      if (url.endsWith('/findings')) {
        const findings = api.findings ?? []
        const files = findings.length > 0 ? ['main.py'] : []
        return Promise.resolve(Response.json({ findings, files }))
      }
      if (url.endsWith('/summary')) {
        const empty = { severities: {}, categories: {} }
        return Promise.resolve(Response.json(api.summary ?? empty))
      }
      return Promise.resolve(Response.json(api.latest))
    },
  )
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={['/repos/octocat/website/pulls/5']}>
      <Routes>
        <Route path="/repos/:owner/:name/pulls/:number" element={<AnalysisPanel />} />
      </Routes>
    </MemoryRouter>,
  )
  await wait(0)
  return fetch
}

function wait(milliseconds: number) {
  return act(() => vi.advanceTimersByTimeAsync(milliseconds))
}

function button() {
  return screen.getByRole<HTMLButtonElement>('button', { name: 'Start analysis' })
}

test('starts an analysis and follows its status', async () => {
  const api = {
    latest: null as object | null,
    start: () => {
      api.latest = analysis('queued')
      return Response.json(api.latest, { status: 202 })
    },
  }
  const fetch = await openPanel(api)
  expect(screen.queryByRole('status')).toBeNull()

  fireEvent.click(button())
  await wait(0)
  expect(fetch).toHaveBeenCalledWith(url, { method: 'POST', credentials: 'include' })
  expect(screen.getByRole('status').textContent).toBe('queued for commit abcdef1')
  expect(button().disabled).toBe(true)

  api.latest = analysis('running')
  await wait(2000)
  expect(screen.getByText('running')).toBeTruthy()

  api.latest = analysis('completed')
  await wait(2000)
  expect(screen.getByText('completed')).toBeTruthy()
  expect(button().disabled).toBe(false)

  // It stops asking once the analysis is done
  const calls = fetch.mock.calls.length
  await wait(10000)
  expect(fetch.mock.calls.length).toBe(calls)
})

test('follows an analysis that was already running', async () => {
  const api = { latest: analysis('running') }
  await openPanel(api)
  expect(button().disabled).toBe(true)

  api.latest = analysis('failed')
  await wait(2000)

  expect(screen.getByText('failed')).toBeTruthy()
  expect(button().disabled).toBe(false)
})

test('shows why an analysis could not start', async () => {
  await openPanel({
    latest: null,
    start: () => Response.json({ detail: 'Already being analyzed' }, { status: 409 }),
  })

  fireEvent.click(button())
  await wait(0)

  expect(screen.getByRole('alert').textContent).toBe('Already being analyzed')
  expect(button().disabled).toBe(false)
})

test('shows findings only once the analysis is completed', async () => {
  const api = {
    latest: analysis('running'),
    findings: [finding],
  }
  await openPanel(api)
  expect(screen.queryByText('User input in a query')).toBeNull()

  api.latest = analysis('completed')
  await wait(2000)
  await wait(0)

  expect(screen.getByText('User input in a query')).toBeTruthy()
})

test.each([null, analysis('queued'), analysis('running'), analysis('failed')])(
  'does not say nothing was found without a completed analysis',
  async (latest) => {
    await openPanel({ latest })

    expect(screen.queryByText(/no problems/i)).toBeNull()
  },
)

test('shows the findings of a partial analysis and names what failed', async () => {
  await openPanel({ latest: analysis('partial', ['Semgrep']), findings: [finding] })
  await wait(0)

  expect(screen.getByRole('status').textContent).toContain('partial')
  expect(screen.getByRole('alert').textContent).toContain('Semgrep')
  expect(screen.getByText('User input in a query')).toBeTruthy()
  expect(button().disabled).toBe(false)
})

test('stops asking after a partial analysis', async () => {
  const api = { latest: analysis('running') }
  const fetch = await openPanel(api)
  api.latest = analysis('partial', ['Semgrep'])
  await wait(2000)
  await wait(0)

  const calls = fetch.mock.calls.length
  await wait(10000)

  expect(fetch.mock.calls.length).toBe(calls)
})

test('does not say the code is clean after a partial analysis', async () => {
  await openPanel({ latest: analysis('partial', ['Semgrep']), findings: [] })
  await wait(0)

  expect(screen.queryByText('The analysis found no problems.')).toBeNull()
  // It is clear that this is only about the ones that worked
  expect(screen.getByText(/other analyzers found no problems/i)).toBeTruthy()
})

test('names every analyzer when they all failed', async () => {
  await openPanel({ latest: analysis('failed', ['Semgrep', 'Lizard']) })

  expect(screen.getByRole('alert').textContent).toContain('Semgrep')
  expect(screen.getByRole('alert').textContent).toContain('Lizard')
  expect(screen.queryByText(/no problems/i)).toBeNull()
})

test('names nothing when every analyzer worked', async () => {
  await openPanel({ latest: analysis('completed'), findings: [finding] })
  await wait(0)

  expect(screen.queryByRole('alert')).toBeNull()
})

const summary = { severities: { High: 1 }, categories: { Security: 1 } }

test.each(['completed', 'partial'])('shows a summary when %s', async (status) => {
  await openPanel({ latest: analysis(status), findings: [finding], summary })
  await wait(0)

  const counts = screen.getByText('1 High')
  const message = screen.getByText('User input in a query')
  expect(counts.compareDocumentPosition(message)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  // Only a partial analysis has a warning
  const warnings = screen.queryAllByText(/may be too low/i)
  expect(warnings).toHaveLength(status === 'partial' ? 1 : 0)
})

test.each(['queued', 'running', 'failed'])('has no summary while %s', async (status) => {
  await openPanel({ latest: analysis(status), summary })
  await wait(0)

  expect(screen.queryByText(/introduced/)).toBeNull()
})

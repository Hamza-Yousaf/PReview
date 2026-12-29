import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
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
  return {
    id: 1,
    created_at: '2026-01-02T15:00:00Z',
    status,
    head_commit: 'abcdef1234567890',
    failed_analyzers,
    error: null as string | null,
    findings: 0,
    introduced: 0 as number | null,
  }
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
  // Older than the latest one
  past?: object[]
  // The analysis in the URL
  opened?: string
  start?: () => Response
  findings?: object[]
  summary?: object
  comparison?: object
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
      if (url.endsWith('/comparison')) {
        return Promise.resolve(Response.json(api.comparison ?? null))
      }
      const analyses = api.latest ? [api.latest, ...(api.past ?? [])] : []
      return Promise.resolve(Response.json(analyses))
    },
  )
  vi.stubGlobal('fetch', fetch)
  const path = '/repos/octocat/website/pulls/5'
  const panel = <AnalysisPanel headCommit="abcdef1234567890" />
  render(
    <MemoryRouter
      initialEntries={[api.opened ? `${path}/analyses/${api.opened}` : path]}
    >
      <Routes>
        <Route path="/repos/:owner/:name/pulls/:number" element={panel} />
        <Route
          path="/repos/:owner/:name/pulls/:number/analyses/:analysisId"
          element={panel}
        />
      </Routes>
    </MemoryRouter>,
  )
  await wait(0)
  return fetch
}

function wait(milliseconds: number) {
  return act(() => vi.advanceTimersByTimeAsync(milliseconds))
}

// The list of past analyses repeats the statuses
const shown = { selector: '[role=status] *' }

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
  expect(screen.getByText('running', shown)).toBeTruthy()

  api.latest = analysis('completed')
  await wait(2000)
  expect(screen.getByText('completed', shown)).toBeTruthy()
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

  expect(screen.getByText('failed', shown)).toBeTruthy()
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

  const counts = screen.getByRole('link', { name: '1 High' })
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

const comparison = {
  previous_id: 7,
  previous_commit: '1234567890abcdef',
  partial: false,
  resolved: [],
  remaining: [],
  added: [],
}

test.each(['completed', 'partial'])('shows a comparison when %s', async (status) => {
  await openPanel({ latest: analysis(status), comparison })
  await wait(0)

  expect(screen.getByText('Resolved (0)')).toBeTruthy()
})

test.each(['queued', 'running', 'failed'])(
  'has no comparison while %s',
  async (status) => {
    await openPanel({ latest: analysis(status), comparison })
    await wait(0)

    expect(screen.queryByText('Resolved (0)')).toBeNull()
  },
)

const latest = { ...analysis('completed'), id: 2, findings: 5, introduced: 3 }
const old = {
  ...analysis('completed'),
  created_at: '2026-01-01T15:00:00Z',
  head_commit: '1234567890abcdef',
  findings: 1,
  introduced: 1,
}

function rows() {
  return within(screen.getByRole('list', { name: 'Past analyses' })).getAllByRole(
    'listitem',
  )
}

function openHistory() {
  fireEvent.click(screen.getByText(/^Past analyses/))
}

test('lists every analysis with its date, commit, status and counts', async () => {
  await openPanel({ latest, past: [old] })
  openHistory()

  const [first, second] = rows()
  expect(first.textContent).toContain(new Date(latest.created_at).toLocaleString())
  expect(first.textContent).toContain('completed for commit abcdef1')
  expect(first.textContent).toContain('5 findings, 3 introduced')
  expect(second.textContent).toContain(new Date(old.created_at).toLocaleString())
  expect(second.textContent).toContain('completed for commit 1234567')
  expect(second.textContent).toContain('1 finding, 1 introduced')
})

test('has no list before the first analysis', async () => {
  await openPanel({ latest: null })

  expect(screen.queryByText(/^Past analyses/)).toBeNull()
})

test('has no counts for a failed analysis', async () => {
  await openPanel({ latest: analysis('failed') })
  openHistory()

  expect(rows()[0].textContent).not.toContain('finding')
})

test.each(['queued', 'running'])('lists an analysis only after %s', async (status) => {
  const api = { latest: { ...latest, status }, past: [old] }
  await openPanel(api)
  openHistory()

  expect(screen.getByText('Past analyses (1)')).toBeTruthy()
  expect(rows()).toHaveLength(1)
  expect(rows()[0].textContent).toContain('commit 1234567')

  api.latest = latest
  await wait(2000)

  expect(screen.getByText('Past analyses (2)')).toBeTruthy()
  expect(rows()[0].textContent).toContain('completed for commit abcdef1')
})

test('has no list during the first analysis', async () => {
  await openPanel({ latest: analysis('running') })

  expect(screen.queryByText(/^Past analyses/)).toBeNull()
})

test('lists analyses from before dates and matching were saved', async () => {
  await openPanel({ latest: { ...latest, created_at: null, introduced: null } })
  openHistory()

  expect(rows()[0].textContent).toContain('Unknown date')
  expect(rows()[0].textContent).toContain('5 findings')
  expect(rows()[0].textContent).not.toContain('introduced')
})

test('labels only analyses of earlier commits as outdated', async () => {
  await openPanel({ latest, past: [old] })
  openHistory()

  const [first, second] = rows()
  expect(first.textContent).not.toContain('Outdated')
  expect(second.textContent).toContain('Outdated')
  expect(screen.getByRole('status').textContent).not.toContain('Outdated')
})

test('opens an old analysis and goes back to the latest', async () => {
  const fetch = await openPanel({ latest, past: [old] })
  openHistory()

  fireEvent.click(within(rows()[1]).getByRole('link'))
  await wait(0)

  expect(screen.getByRole('status').textContent).toContain('commit 1234567')
  expect(screen.getByRole('status').textContent).toContain('Outdated')
  expect(fetch.mock.calls.some(([url]) => url.endsWith('/analyses/1/findings'))).toBe(
    true,
  )

  fireEvent.click(screen.getByText('View the latest analysis'))
  await wait(0)

  expect(screen.getByRole('status').textContent).toBe('completed for commit abcdef1')
  expect(screen.queryByText('View the latest analysis')).toBeNull()
})

test('opens the analysis in the URL', async () => {
  await openPanel({ latest, past: [old], opened: '1' })

  expect(screen.getByRole('status').textContent).toContain('commit 1234567')
})

test.each(['99', 'abc'])('shows a message when analysis %s is missing', async (id) => {
  await openPanel({ latest, opened: id })

  expect(screen.getByRole('alert').textContent).toBe('Analysis not found.')
  expect(screen.queryByRole('status')).toBeNull()
})

test('shows a new analysis when it starts from an old one', async () => {
  const api = {
    latest: latest as object,
    past: [old],
    opened: '1',
    start: () => {
      api.past = [latest, old]
      api.latest = { ...analysis('queued'), id: 3 }
      return Response.json(api.latest, { status: 202 })
    },
  }
  await openPanel(api)

  fireEvent.click(button())
  await wait(0)

  expect(screen.getByRole('status').textContent).toBe('queued for commit abcdef1')
})

test('uses the commit of a new analysis as the current one', async () => {
  // Pushed after the page was opened
  const pushed = { ...analysis('queued'), id: 3, head_commit: 'fedcba0987654321' }
  const api = {
    latest: latest as object,
    past: [] as object[],
    start: () => {
      api.latest = pushed
      api.past = [latest]
      return Response.json(pushed, { status: 202 })
    },
  }
  await openPanel(api)
  expect(screen.queryByText('Outdated')).toBeNull()

  fireEvent.click(button())
  await wait(0)
  openHistory()

  expect(screen.getByRole('status').textContent).not.toContain('Outdated')
  expect(rows()).toHaveLength(1)
  expect(rows()[0].textContent).toContain('Outdated')
})

test('says why an analysis failed', async () => {
  const error = 'Could not reach GitHub. Please try again.'
  await openPanel({ latest: { ...analysis('failed'), error } })

  expect(screen.getByRole('alert').textContent).toBe(error)
  expect(button().disabled).toBe(false)
})

test('starts the analysis again after an error', async () => {
  let attempts = 0
  const api = {
    latest: null as object | null,
    start: () => {
      attempts += 1
      if (attempts === 1) {
        return Response.json({ detail: 'No Redis.', retry: true }, { status: 503 })
      }
      api.latest = analysis('queued')
      return Response.json(api.latest, { status: 202 })
    },
  }
  await openPanel(api)
  fireEvent.click(button())
  await wait(0)
  expect(screen.getByRole('alert').textContent).toBe('No Redis.')

  fireEvent.click(screen.getByText('Try again'))
  await wait(0)

  expect(screen.getByRole('status').textContent).toContain('queued')
  expect(screen.queryByRole('alert')).toBeNull()
})

test('keeps following an analysis after a failed request', async () => {
  const api = { latest: analysis('running') }
  const fetch = await openPanel(api)
  fetch.mockRejectedValueOnce(new Error('offline'))
  await wait(2000)
  expect(screen.getByRole('alert').textContent).toContain('Could not reach the API')

  api.latest = analysis('failed')
  await wait(2000)

  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('failed', shown)).toBeTruthy()
})

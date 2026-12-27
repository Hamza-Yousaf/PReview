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

function analysis(status: string) {
  return { id: 1, status, head_commit: 'abcdef1234567890' }
}

// The latest analysis can be changed during a test
async function openPanel(api: { latest: object | null; start?: () => Response }) {
  const fetch = vi.fn<(url: string, options: RequestInit) => Promise<Response>>(
    (_url, options) =>
      Promise.resolve(
        options.method === 'POST' ? api.start!() : Response.json(api.latest),
      ),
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

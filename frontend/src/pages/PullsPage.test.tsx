import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import PullsPage from './PullsPage'

afterEach(cleanup)

const pull = {
  number: 5,
  title: 'Add search',
  author: 'octocat',
  branch: 'search-branch',
  status: 'open',
  updated_at: '2026-01-02T12:00:00Z',
}

const trend = [
  {
    pull_number: 5,
    analysis_id: 9,
    created_at: '2026-01-02T12:00:00Z',
    severities: { Critical: 0, High: 1, Medium: 0, Low: 0 },
  },
]

function fakeApi(data: object, status = 200) {
  const fetch = vi.fn<(url: string) => Promise<Response>>((url) =>
    Promise.resolve(
      url.endsWith('/trend') ? Response.json(trend) : Response.json(data, { status }),
    ),
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

function openPage(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/repos/:owner/:name" element={<PullsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

test('shows open pull requests by default', async () => {
  const fetch = fakeApi({ pulls: [pull], has_next: false })

  openPage('/repos/octocat/website')

  expect(screen.getByText('Loading...')).toBeTruthy()
  const link = await screen.findByText('Add search')
  expect(link.getAttribute('href')).toBe('/repos/octocat/website/pulls/5')
  expect(link.closest('li')!.textContent).toContain('#5')
  expect(screen.getByText(/by octocat from search-branch, updated/)).toBeTruthy()
  expect(fetch.mock.lastCall?.[0]).toBe(
    'http://localhost:8000/repos/octocat/website/pulls?state=open&page=1',
  )
  expect(screen.queryByText('Next')).toBeNull()
})

test('reads the filter and page from the URL', async () => {
  const fetch = fakeApi({ pulls: [pull], has_next: true })

  openPage('/repos/octocat/website?state=closed&page=2')

  expect(await screen.findByText('Previous')).toBeTruthy()
  expect(fetch.mock.lastCall?.[0]).toContain('?state=closed&page=2')

  fireEvent.click(screen.getByText('Next'))

  expect(await screen.findByText('Add search')).toBeTruthy()
  expect(fetch.mock.lastCall?.[0]).toContain('?state=closed&page=3')
})

test('changing the filter goes back to the first page', async () => {
  const fetch = fakeApi({ pulls: [pull], has_next: false })
  openPage('/repos/octocat/website?state=open&page=2')
  await screen.findByText('Add search')

  fireEvent.click(screen.getByText('Merged and closed'))

  expect(await screen.findByText('Add search')).toBeTruthy()
  expect(fetch.mock.lastCall?.[0]).toContain('?state=closed&page=1')
})

test('keeps the trend chart when the filter changes', async () => {
  const fetch = fakeApi({ pulls: [pull], has_next: false })
  openPage('/repos/octocat/website')
  expect(await screen.findByText('Introduced findings per pull request')).toBeTruthy()

  fireEvent.click(screen.getByText('Merged and closed'))
  await screen.findByText('Add search')

  expect(screen.getByText('Introduced findings per pull request')).toBeTruthy()
  const urls = fetch.mock.calls.map(([url]) => url)
  expect(urls.filter((url) => url.endsWith('/trend'))).toHaveLength(1)
})

test('shows a message when there are no pull requests', async () => {
  fakeApi({ pulls: [], has_next: false })

  openPage('/repos/octocat/website')

  expect(await screen.findByText('No pull requests found.')).toBeTruthy()
})

test('shows the error from the API', async () => {
  fakeApi({ detail: 'Not found' }, 404)

  openPage('/repos/octocat/missing')

  expect(await screen.findByText('Not found')).toBeTruthy()
})

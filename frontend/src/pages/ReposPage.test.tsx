import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import ReposPage from './ReposPage'

afterEach(cleanup)

const installUrl = 'https://github.com/apps/example/installations/new'

function fakeApi(response: Response) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
}

test('searches repositories by name', async () => {
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  fakeApi(
    Response.json({
      repos: [
        { full_name: 'octocat/api', private: true, pushed_at: yesterday.toISOString() },
        { full_name: 'octocat/website', private: false, pushed_at: null },
      ],
      install_url: installUrl,
    }),
  )
  render(<ReposPage />, { wrapper: MemoryRouter })
  const link = await screen.findByRole('link', { name: /api/ })
  expect(link.getAttribute('href')).toBe('/repos/octocat/api')
  expect(link.textContent).toContain('Private')
  expect(link.textContent).toContain('Pushed yesterday')
  expect(screen.getByRole('link', { name: /website/ })).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('2 repositories')

  const search = screen.getByLabelText('Search by name')
  fireEvent.change(search, { target: { value: 'WEB' } })

  expect(screen.queryByRole('link', { name: /api/ })).toBeNull()
  expect(screen.getByRole('link', { name: /website/ })).toBeTruthy()
  expect(screen.getByRole('status').textContent).toBe('1 of 2 repositories')

  fireEvent.change(search, { target: { value: 'missing' } })

  expect(screen.getByText('No repositories match your search.')).toBeTruthy()
})

test('keeps the search after going back', async () => {
  const repos = [
    { full_name: 'octocat/api', private: false, pushed_at: null },
    { full_name: 'octocat/website', private: false, pushed_at: null },
  ]
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ repos, install_url: installUrl })),
  )
  function RepoPage() {
    const navigate = useNavigate()
    return <button onClick={() => navigate(-1)}>Back</button>
  }
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<ReposPage />} />
        <Route path="/repos/:owner/:name" element={<RepoPage />} />
      </Routes>
    </MemoryRouter>,
  )
  const search = await screen.findByLabelText('Search by name')
  fireEvent.change(search, { target: { value: 'web' } })

  fireEvent.click(screen.getByRole('link', { name: /website/ }))
  fireEvent.click(await screen.findByText('Back'))

  expect(await screen.findByRole('link', { name: /website/ })).toBeTruthy()
  expect(screen.getByLabelText('Search by name')).toHaveProperty('value', 'web')
  expect(screen.queryByRole('link', { name: /api/ })).toBeNull()
})

test('links to GitHub to manage repositories', async () => {
  fakeApi(
    Response.json({
      repos: [{ full_name: 'octocat/api', private: true, pushed_at: null }],
      install_url: installUrl,
    }),
  )

  render(<ReposPage />, { wrapper: MemoryRouter })

  const link = await screen.findByText('Manage on GitHub')
  expect(link.getAttribute('href')).toBe(installUrl)
})

test('links to GitHub when there are no repositories', async () => {
  fakeApi(Response.json({ repos: [], install_url: installUrl }))

  render(<ReposPage />, { wrapper: MemoryRouter })

  const link = await screen.findByText('Choose repositories')
  expect(link.getAttribute('href')).toBe(installUrl)
})

test('shows the error from the API', async () => {
  fakeApi(Response.json({ detail: 'Rate limit reached' }, { status: 429 }))

  render(<ReposPage />, { wrapper: MemoryRouter })

  expect(await screen.findByText('Rate limit reached')).toBeTruthy()
})

test('shows an error when the API is down', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')))

  render(<ReposPage />, { wrapper: MemoryRouter })

  expect(await screen.findByText(/Could not reach the API/)).toBeTruthy()
})

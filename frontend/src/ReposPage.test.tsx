import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import ReposPage from './ReposPage'

afterEach(cleanup)

const installUrl = 'https://github.com/apps/example/installations/new'

function fakeApi(response: Response) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response))
}

test('searches repositories by name', async () => {
  fakeApi(
    Response.json({
      repos: [
        { full_name: 'octocat/api', private: true },
        { full_name: 'octocat/website', private: false },
      ],
      install_url: installUrl,
    }),
  )
  render(<ReposPage />, { wrapper: MemoryRouter })
  const link = await screen.findByText('octocat/api')
  expect(link.getAttribute('href')).toBe('/repos/octocat/api')
  expect(screen.getByText('octocat/website')).toBeTruthy()

  const search = screen.getByLabelText('Search by name')
  fireEvent.change(search, { target: { value: 'WEB' } })

  expect(screen.queryByText('octocat/api')).toBeNull()
  expect(screen.getByText('octocat/website')).toBeTruthy()

  fireEvent.change(search, { target: { value: 'missing' } })

  expect(screen.getByText('No repositories match your search.')).toBeTruthy()
})

test('links to GitHub to manage repositories', async () => {
  fakeApi(
    Response.json({
      repos: [{ full_name: 'octocat/api', private: true }],
      install_url: installUrl,
    }),
  )

  render(<ReposPage />, { wrapper: MemoryRouter })

  const link = await screen.findByText('Manage repositories')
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

  expect(await screen.findByText(/Could not load your repositories/)).toBeTruthy()
})

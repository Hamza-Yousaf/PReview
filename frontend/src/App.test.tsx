import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import App from './App'

afterEach(cleanup)

const user = {
  username: 'octocat',
  name: 'Octo Cat',
  avatar_url: 'https://example.com/octocat.png',
}

function fakeApi(loggedIn: boolean) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.endsWith('/auth/me')) {
        return Promise.resolve(
          loggedIn ? Response.json(user) : new Response(null, { status: 401 }),
        )
      }
      if (url.endsWith('/auth/logout')) {
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      return Promise.resolve(
        Response.json({ repos: [], install_url: '', pulls: [], has_next: false }),
      )
    }),
  )
}

test('shows only the login page when logged out', async () => {
  fakeApi(false)

  render(<App />, { wrapper: MemoryRouter })

  const link = await screen.findByText('Log in with GitHub')
  expect(link.getAttribute('href')).toBe('http://localhost:8000/auth/login')
  expect(screen.queryByText('Repositories')).toBeNull()
})

test('shows the user and the repos page when logged in', async () => {
  fakeApi(true)

  render(<App />, { wrapper: MemoryRouter })

  expect(await screen.findByText('Octo Cat')).toBeTruthy()
  expect(await screen.findByText('Repositories')).toBeTruthy()
})

test('opens the pull requests of a repo', async () => {
  fakeApi(true)

  render(
    <MemoryRouter initialEntries={['/repos/octocat/website']}>
      <App />
    </MemoryRouter>,
  )

  expect(await screen.findByText('octocat/website')).toBeTruthy()
})

test('returns to the login page after logging out', async () => {
  fakeApi(true)
  render(<App />, { wrapper: MemoryRouter })

  fireEvent.click(await screen.findByText('Log out'))

  expect(await screen.findByText('Log in with GitHub')).toBeTruthy()
  expect(screen.queryByText('Octo Cat')).toBeNull()
})

test('shows an error when the API is down', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')))

  render(<App />, { wrapper: MemoryRouter })

  expect(await screen.findByText(/Could not reach the API/)).toBeTruthy()
})

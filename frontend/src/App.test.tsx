import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from './App'

afterEach(cleanup)

// jsdom has no matchMedia
function fakeSystemTheme(dark: boolean) {
  vi.stubGlobal('matchMedia', () => ({ matches: dark }))
}

beforeEach(() => {
  localStorage.clear()
  fakeSystemTheme(false)
})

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

test('does not show the login page when the database is down', async () => {
  const answers = [
    Response.json({ detail: 'No database.', retry: true }, { status: 503 }),
    Response.json(user),
    Response.json({ repos: [], install_url: '' }),
  ]
  vi.stubGlobal('fetch', vi.fn(async () => answers.shift()))
  render(<App />, { wrapper: MemoryRouter })
  expect(await screen.findByText('No database.')).toBeTruthy()
  expect(screen.queryByText('Log in with GitHub')).toBeNull()

  fireEvent.click(screen.getByText('Try again'))

  expect(await screen.findByText('Octo Cat')).toBeTruthy()
})

test('shows why logging out failed and stays logged in', async () => {
  const answers = [
    Response.json(user),
    Response.json({ repos: [], install_url: '' }),
    Response.json({ detail: 'No database.', retry: true }, { status: 503 }),
    new Response(null, { status: 204 }),
  ]
  vi.stubGlobal('fetch', vi.fn(async () => answers.shift()))
  render(<App />, { wrapper: MemoryRouter })
  fireEvent.click(await screen.findByText('Log out'))
  expect(await screen.findByText('No database.')).toBeTruthy()
  expect(screen.getByText('Octo Cat')).toBeTruthy()

  fireEvent.click(screen.getByText('Try again'))

  expect(await screen.findByText('Log in with GitHub')).toBeTruthy()
})

test.each([
  ['github', /GitHub/],
  ['expired', /could not be verified/],
])('explains a failed login (%s)', async (reason, message) => {
  fakeApi(false)

  render(
    <MemoryRouter initialEntries={[`/?login_error=${reason}`]}>
      <App />
    </MemoryRouter>,
  )

  expect((await screen.findByRole('alert')).textContent).toMatch(message)
  expect(screen.getByText('Log in with GitHub')).toBeTruthy()
})

test('does not show other text from the URL', async () => {
  fakeApi(false)

  render(
    <MemoryRouter initialEntries={['/?login_error=Call+this+number']}>
      <App />
    </MemoryRouter>,
  )

  expect(await screen.findByText('Log in with GitHub')).toBeTruthy()
  expect(screen.queryByText(/Call this number/)).toBeNull()
})

test('follows the system theme until the user chooses one', async () => {
  fakeApi(false)
  fakeSystemTheme(true)
  const { unmount } = render(<App />, { wrapper: MemoryRouter })
  expect(localStorage.getItem('theme')).toBeNull()

  fireEvent.click(await screen.findByText('Light mode'))

  expect(localStorage.getItem('theme')).toBe('light')
  unmount()
  render(<App />, { wrapper: MemoryRouter })
  expect(await screen.findByText('Dark mode')).toBeTruthy()
})

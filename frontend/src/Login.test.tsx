import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import Login from './Login'

test('shows the login link when logged out', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
  )

  render(<Login />)

  const link = await screen.findByText('Log in with GitHub')
  expect(link.getAttribute('href')).toBe('http://localhost:8000/auth/login')
})

test('shows the user when logged in', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json({
        username: 'octocat',
        name: 'Octo Cat',
        avatar_url: 'https://example.com/octocat.png',
      }),
    ),
  )

  const { container } = render(<Login />)

  expect(await screen.findByText('Octo Cat')).toBeTruthy()
  expect(container.querySelector('img')?.src).toBe(
    'https://example.com/octocat.png',
  )
})

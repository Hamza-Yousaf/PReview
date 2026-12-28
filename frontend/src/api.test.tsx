import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { useApi } from './api'
import ErrorMessage from './components/ErrorMessage'

afterEach(cleanup)

function Page({ path }: { path: string }) {
  const { data, error, retry } = useApi<{ name: string }>(path)
  if (error) return <ErrorMessage error={error} onRetry={retry} />
  return <p>{data ? data.name : 'Loading...'}</p>
}

function fakeApi(...answers: (() => Promise<Response>)[]) {
  const fetch = vi.fn<(url: string) => Promise<Response>>(() => answers.shift()!())
  vi.stubGlobal('fetch', fetch)
  return fetch
}

function fails(status: number, retry: boolean) {
  return async () => Response.json({ detail: 'It broke.', retry }, { status })
}

const works = async () => Response.json({ name: 'octocat' })

test('loads again after an error that can be retried', async () => {
  const fetch = fakeApi(fails(502, true), works)
  render(<Page path="/repos" />)
  expect((await screen.findByRole('alert')).textContent).toBe('It broke.')

  fireEvent.click(screen.getByText('Try again'))

  expect(await screen.findByText('octocat')).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'http://localhost:8000/repos',
    'http://localhost:8000/repos',
  ])
})

test('shows the error again when the retry fails too', async () => {
  const fetch = fakeApi(fails(502, true), fails(502, true))
  render(<Page path="/repos" />)

  fireEvent.click(await screen.findByText('Try again'))

  expect((await screen.findByRole('alert')).textContent).toBe('It broke.')
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('has no retry when it would not help', async () => {
  fakeApi(fails(404, false))
  render(<Page path="/repos" />)

  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.queryByText('Try again')).toBeNull()
  expect(screen.queryByText('Log in')).toBeNull()
})

test('links to the login when it has ended', async () => {
  fakeApi(fails(401, false))
  render(<Page path="/repos" />)

  const link = await screen.findByText('Log in')
  expect(link.getAttribute('href')).toBe('http://localhost:8000/auth/login')
})

test('can retry when the API cannot be reached', async () => {
  fakeApi(() => Promise.reject(new TypeError('Failed to fetch')), works)
  render(<Page path="/repos" />)
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Could not reach the API',
  )

  fireEvent.click(screen.getByText('Try again'))

  expect(await screen.findByText('octocat')).toBeTruthy()
})

test.each([500, 200])('handles a %s answer that is not JSON', async (status) => {
  fakeApi(async () => new Response('<html>', { status }))
  render(<Page path="/repos" />)

  const message = (await screen.findByRole('alert')).textContent
  expect(message).toBeTruthy()
  expect(message).not.toContain('<html>')
  expect(screen.getByText('Try again')).toBeTruthy()
})

test('ignores an answer for an earlier path', async () => {
  let answerFirst: (response: Response) => void = () => {}
  fakeApi(() => new Promise((resolve) => (answerFirst = resolve)), works)
  const { rerender } = render(<Page path="/first" />)
  rerender(<Page path="/second" />)
  expect(await screen.findByText('octocat')).toBeTruthy()

  answerFirst(Response.json({ name: 'too late' }))
  await new Promise((resolve) => setTimeout(resolve))

  expect(screen.getByText('octocat')).toBeTruthy()
})

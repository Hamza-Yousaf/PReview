import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import PullPage from './PullPage'

afterEach(cleanup)

const pull = {
  number: 5,
  title: 'Add search',
  description: 'Adds a **search** box',
  author: 'octocat',
  branch: 'search-branch',
  base_branch: 'main',
  status: 'open',
  url: 'https://github.com/octocat/website/pull/5',
  commits: [
    {
      sha: 'abcdef1234567890',
      message: 'Add search box',
      author: 'Octo Cat',
      url: 'https://github.com/octocat/website/commit/abcdef1234567890',
    },
  ],
}

function openPage(data: object, status = 200) {
  const fetch = vi.fn<(url: string) => Promise<Response>>((url) => {
    if (url.endsWith('/files')) return Promise.resolve(Response.json({ files: [] }))
    if (url.endsWith('/latest')) return Promise.resolve(Response.json(null))
    return Promise.resolve(Response.json(data, { status }))
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={['/repos/octocat/website/pulls/5']}>
      <Routes>
        <Route path="/repos/:owner/:name/pulls/:number" element={<PullPage />} />
      </Routes>
    </MemoryRouter>,
  )
  return fetch
}

test('shows the details and commits', async () => {
  const fetch = openPage(pull)

  expect(screen.getByText('Loading...')).toBeTruthy()
  expect(await screen.findByText('Add search')).toBeTruthy()
  expect(screen.getByText('open')).toBeTruthy()
  expect(screen.getByText(/#5 by octocat from search-branch into main/)).toBeTruthy()
  expect(screen.getByText('Add search box').getAttribute('href')).toBe(
    pull.commits[0].url,
  )
  expect(screen.getByText('abcdef1 by Octo Cat')).toBeTruthy()
  expect(await screen.findByText('No files changed.')).toBeTruthy()
  expect(fetch.mock.calls[0][0]).toBe(
    'http://localhost:8000/repos/octocat/website/pulls/5',
  )
})

test('renders Markdown, including task lists', async () => {
  openPage({ ...pull, description: 'A **bold** word\n\n- [x] Done' })

  expect((await screen.findByText('bold')).tagName).toBe('STRONG')
  expect(screen.getByRole<HTMLInputElement>('checkbox').checked).toBe(true)
})

test('does not render dangerous descriptions', async () => {
  openPage({
    ...pull,
    description: `Safe text

<script>alert(1)</script>

<img src="x" onerror="alert(1)">

[click me](javascript:alert(1))`,
  })

  expect(await screen.findByText('Safe text')).toBeTruthy()
  expect(document.querySelector('script, img, [onerror]')).toBeNull()
  expect(screen.getByText('click me').getAttribute('href')).toBe('')
})

test('shows a message when there is no description', async () => {
  openPage({ ...pull, description: null })

  expect(await screen.findByText('No description.')).toBeTruthy()
})

test('shows the error from the API', async () => {
  openPage({ detail: 'Not found' }, 404)

  expect(await screen.findByText('Not found')).toBeTruthy()
})

test('shows a message when the number is invalid', async () => {
  openPage({ detail: [{ msg: 'Input should be a valid integer' }] }, 422)

  expect(await screen.findByText('Pull request not found.')).toBeTruthy()
})

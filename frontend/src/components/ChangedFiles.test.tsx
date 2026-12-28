import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import ChangedFiles from './ChangedFiles'

afterEach(cleanup)

const file = {
  name: 'search.py',
  old_name: null,
  status: 'modified',
  additions: 1,
  deletions: 1,
  lines: [
    { type: 'header', old: null, new: null, text: '@@ -7,2 +7,2 @@' },
    { type: 'unchanged', old: 7, new: 7, text: 'same line' },
    { type: 'deleted', old: 8, new: null, text: 'old line' },
    { type: 'added', old: null, new: 8, text: 'new line' },
  ],
}

function showFiles(data: object, status = 200) {
  const fetch = vi.fn<(url: string) => Promise<Response>>(() =>
    Promise.resolve(Response.json(data, { status })),
  )
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={['/repos/octocat/website/pulls/5']}>
      <Routes>
        <Route path="/repos/:owner/:name/pulls/:number" element={<ChangedFiles />} />
      </Routes>
    </MemoryRouter>,
  )
  return fetch
}

function cells(text: string) {
  const row = screen.getByText(text).closest('tr')!
  return [...row.children].map((cell) => cell.textContent)
}

test('lists files and shows the diff when opened', async () => {
  const fetch = showFiles({ files: [file] })

  const name = await screen.findByText('search.py')
  expect(fetch.mock.lastCall?.[0]).toBe(
    'http://localhost:8000/repos/octocat/website/pulls/5/files',
  )
  expect(screen.getByText('modified')).toBeTruthy()
  expect(screen.getByText('+1')).toBeTruthy()
  expect(screen.getByText('-1')).toBeTruthy()
  expect(screen.queryByText('new line')).toBeNull()

  fireEvent.click(name)

  expect(cells('same line')).toEqual(['7', '7', '', 'same line'])
  expect(cells('old line')).toEqual(['8', '', '-', 'old line'])
  expect(cells('new line')).toEqual(['', '8', '+', 'new line'])

  fireEvent.click(name)

  expect(screen.queryByText('new line')).toBeNull()
})

test('shows the old name of a renamed file', async () => {
  showFiles({ files: [{ ...file, old_name: 'find.py', status: 'renamed' }] })

  expect(await screen.findByText('find.py → search.py')).toBeTruthy()
})

test('explains a missing diff', async () => {
  showFiles({
    files: [
      { ...file, name: 'logo.png', additions: 0, deletions: 0, lines: null },
      { ...file, name: 'huge.json', additions: 90000, lines: null },
    ],
  })

  fireEvent.click(await screen.findByText('logo.png'))
  expect(screen.getByText(/The file may be binary/)).toBeTruthy()

  fireEvent.click(screen.getByText('huge.json'))
  expect(screen.getByText(/GitHub left out this diff/)).toBeTruthy()
})

test('shows a message when no files changed', async () => {
  showFiles({ files: [] })

  expect(await screen.findByText('No files changed.')).toBeTruthy()
})

test('shows the error from the API', async () => {
  showFiles({ detail: 'Not found' }, 404)

  expect(await screen.findByText('Not found')).toBeTruthy()
})

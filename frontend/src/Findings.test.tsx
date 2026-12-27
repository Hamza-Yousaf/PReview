import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import Findings from './Findings'

afterEach(cleanup)

function finding(id: number, severity: string, category: string, file: string) {
  return {
    id,
    severity,
    category,
    message: `Problem ${id}`,
    file,
    start_line: 7,
    end_line: 9,
  }
}

function openFindings(response: () => Promise<Response>) {
  const fetch = vi.fn(response)
  vi.stubGlobal('fetch', fetch)
  render(<Findings analysisId={12} />)
  return fetch
}

test('lists findings in the order the API gives', async () => {
  const fetch = openFindings(async () =>
    Response.json({
      findings: [
        finding(1, 'High', 'Security', 'api/users.py'),
        finding(2, 'Medium', 'Bug', 'web/server.ts'),
      ],
    }),
  )

  const items = await screen.findAllByRole('listitem')

  expect(fetch).toHaveBeenCalledWith('http://localhost:8000/analyses/12/findings', {
    credentials: 'include',
  })
  expect(items).toHaveLength(2)
  for (const text of ['High', 'Security', 'Problem 1', 'api/users.py', '7']) {
    expect(items[0].textContent).toContain(text)
  }
  for (const text of ['Medium', 'Bug', 'Problem 2', 'web/server.ts']) {
    expect(items[1].textContent).toContain(text)
  }
})

test('says so when nothing was found', async () => {
  openFindings(async () => Response.json({ findings: [] }))

  expect(await screen.findByText(/no problems/i)).toBeTruthy()
  expect(screen.queryByRole('listitem')).toBeNull()
})

test('does not claim the code is clean while loading', () => {
  openFindings(() => new Promise(() => {}))

  expect(screen.queryByText(/no problems/i)).toBeNull()
})

test('shows an error from the API', async () => {
  openFindings(async () =>
    Response.json({ detail: 'Analysis not found.' }, { status: 404 }),
  )

  expect((await screen.findByRole('alert')).textContent).toBe('Analysis not found.')
  expect(screen.queryByText(/no problems/i)).toBeNull()
})

test('shows an error when the API cannot be reached', async () => {
  openFindings(() => Promise.reject(new Error('offline')))

  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.queryByText(/no problems/i)).toBeNull()
})

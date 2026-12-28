import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import Comparison from './Comparison'

afterEach(cleanup)

function finding(id: number, message: string) {
  return {
    id,
    severity: 'High',
    category: 'Security',
    message,
    file: 'main.py',
    start_line: 7,
    end_line: 7,
    introduced: true,
    other_messages: [],
    package: null,
    version: null,
    fixed_version: null,
    advisory_url: null,
    advisory_details: null,
    snippet: '',
    snippet_start: null,
  }
}

const comparison = {
  previous_id: 11,
  previous_commit: '1234567890abcdef',
  partial: false,
  resolved: [finding(1, 'Fixed problem')],
  remaining: [finding(2, 'Kept problem'), finding(3, 'Other kept problem')],
  added: [] as object[],
}

function openComparison(response: () => Promise<Response>) {
  const fetch = vi.fn(response)
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={['/repos/octocat/website/pulls/5']}>
      <Routes>
        <Route
          path="/repos/:owner/:name/pulls/:number"
          element={<Comparison analysisId={12} headCommit="abcdef1234567890" />}
        />
      </Routes>
    </MemoryRouter>,
  )
  return fetch
}

function group(title: string) {
  return screen.getByText(title).closest('details')!
}

test('groups the findings', async () => {
  const fetch = openComparison(async () => Response.json(comparison))

  expect(await screen.findByText('Resolved (1)')).toBeTruthy()
  expect(fetch).toHaveBeenCalledWith('http://localhost:8000/analyses/12/comparison', {
    credentials: 'include',
  })
  expect(within(group('Resolved (1)')).getByText('Fixed problem')).toBeTruthy()
  expect(within(group('Remaining (2)')).getAllByRole('listitem')).toHaveLength(2)
  expect(within(group('Added (0)')).queryByRole('listitem')).toBeNull()
})

test('links to the previous analysis', async () => {
  openComparison(async () => Response.json(comparison))

  const link = await screen.findByRole('link', { name: /1234567/ })

  expect(link.getAttribute('href')).toBe('/repos/octocat/website/pulls/5/analyses/11')
})

test.each([
  ['Resolved (1)', '1234567890abcdef'],
  ['Remaining (2)', 'abcdef1234567890'],
])('%s findings link to the commit they were found in', async (title, commit) => {
  openComparison(async () => Response.json(comparison))
  await screen.findByText(title)

  const list = within(group(title))
  fireEvent.click(list.getAllByText('Details')[0])

  expect(list.getByText('View on GitHub').getAttribute('href')).toContain(
    `/blob/${commit}/main.py`,
  )
})

test.each([true, false])('warns only when partial (%s)', async (partial) => {
  openComparison(async () => Response.json({ ...comparison, partial }))
  await screen.findByText('Resolved (1)')

  expect(screen.queryAllByText(/partial/i)).toHaveLength(partial ? 1 : 0)
})

test('shows nothing without a previous analysis', async () => {
  openComparison(async () => Response.json(null))
  await new Promise((resolve) => setTimeout(resolve))

  expect(document.body.textContent).toBe('')
})

test('shows errors', async () => {
  openComparison(async () =>
    Response.json({ detail: 'Analysis not found.' }, { status: 404 }),
  )
  expect((await screen.findByRole('alert')).textContent).toBe('Analysis not found.')
  cleanup()

  openComparison(() => Promise.reject(new Error()))
  expect((await screen.findByRole('alert')).textContent).toContain('Could not reach')
})

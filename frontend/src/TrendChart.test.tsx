import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { ResponsiveContainerProps } from 'recharts'
import { afterEach, expect, test, vi } from 'vitest'
import TrendChart from './TrendChart'

// The test browser has no layout, so the chart gets a fixed width
vi.mock('recharts', async (importOriginal) => {
  const recharts = await importOriginal<typeof import('recharts')>()
  return {
    ...recharts,
    ResponsiveContainer: (props: ResponsiveContainerProps) => (
      <recharts.ResponsiveContainer {...props} width={600} />
    ),
  }
})

afterEach(cleanup)

function pull(number: number, severities: object, created_at: string | null = null) {
  return {
    pull_number: number,
    analysis_id: number + 100,
    created_at,
    severities: { Critical: 0, High: 0, Medium: 0, Low: 0, ...severities },
  }
}

function openChart(response: () => Promise<Response>) {
  const fetch = vi.fn(response)
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={['/repos/octocat/website']}>
      <Routes>
        <Route path="/repos/:owner/:name" element={<TrendChart />} />
      </Routes>
    </MemoryRouter>,
  )
  return fetch
}

test('shows a bar for each pull request in the order the API gives', async () => {
  const fetch = openChart(async () =>
    Response.json([pull(7, { High: 1 }), pull(3, { High: 2, Low: 2 })]),
  )
  await screen.findByText('Introduced findings per pull request')

  expect(fetch).toHaveBeenCalledWith(
    'http://localhost:8000/repos/octocat/website/trend',
    { credentials: 'include' },
  )
  // The chart is drawn just after the page around it
  await waitFor(() => expect(document.querySelector('.recharts-bar')).toBeTruthy())
  const labels = document.querySelectorAll('.recharts-xAxis-tick-labels text')
  expect([...labels].map((label) => label.textContent)).toEqual(['#7', '#3'])
  // Each severity is a series, with the most serious at the bottom
  const series = [...document.querySelectorAll('.recharts-bar')]
  const bars = series.map((bar) => bar.querySelectorAll('path').length)
  expect(bars).toEqual([0, 2, 0, 1])
})

test('names the severities from most to least serious', async () => {
  openChart(async () => Response.json([pull(3, { High: 2 })]))
  await screen.findByText('Introduced findings per pull request')

  await waitFor(() => expect(document.querySelector('.recharts-bar')).toBeTruthy())
  const names = document.querySelectorAll('.recharts-legend-item-text')
  expect([...names].map((name) => name.textContent)).toEqual([
    'Critical',
    'High',
    'Medium',
    'Low',
  ])
})

test('links to the analysis that was counted', async () => {
  openChart(async () => Response.json([pull(3, { High: 2 })]))

  const link = await screen.findByRole('link', { name: '#3', hidden: true })

  expect(link.getAttribute('href')).toBe('/repos/octocat/website/pulls/3/analyses/103')
})

test('has a table with every count', async () => {
  const date = '2026-01-02T15:00:00Z'
  openChart(async () =>
    Response.json([pull(3, { High: 2, Low: 1 }, date), pull(4, {}, null)]),
  )

  const rows = within(await screen.findByRole('table', { hidden: true })).getAllByRole(
    'row',
    { hidden: true },
  )
  const cells = rows.map((row) => [...row.children].map((cell) => cell.textContent))

  expect(cells).toEqual([
    ['Pull request', 'Analyzed', 'Critical', 'High', 'Medium', 'Low'],
    ['#3', new Date(date).toLocaleDateString(), '0', '2', '0', '1'],
    ['#4', 'Unknown date', '0', '0', '0', '0'],
  ])
})

test('shows nothing before the first complete analysis', async () => {
  openChart(async () => Response.json([]))
  await new Promise((resolve) => setTimeout(resolve))

  expect(screen.queryByText('Introduced findings per pull request')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('shows errors', async () => {
  openChart(async () => Response.json({ detail: 'Log in first.' }, { status: 401 }))
  expect((await screen.findByRole('alert')).textContent).toBe('Log in first.')
  cleanup()

  openChart(() => Promise.reject(new Error()))
  expect((await screen.findByRole('alert')).textContent).toContain('Could not reach')
})

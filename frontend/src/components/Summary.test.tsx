import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import Summary from './Summary'

afterEach(cleanup)

function openSummary(response: () => Promise<Response>, partial = false) {
  const fetch = vi.fn(response)
  vi.stubGlobal('fetch', fetch)
  const { container } = render(
    <MemoryRouter>
      <Summary analysisId={12} partial={partial} />
    </MemoryRouter>,
  )
  return { fetch, container }
}

test('shows the counts by severity and category', async () => {
  const { fetch, container } = openSummary(async () =>
    Response.json({
      severities: { High: 2, Medium: 1 },
      categories: { Security: 2, Bug: 1 },
    }),
  )

  await screen.findByText('introduced')
  for (const text of ['3 introduced', '0 Critical', '2 High', '1 Medium', '0 Low']) {
    expect(container.textContent).toContain(text)
  }
  expect(screen.getByText('2 Security')).toBeTruthy()
  expect(screen.getByText('1 Bug')).toBeTruthy()
  expect(screen.queryByText(/may be too low/i)).toBeNull()
  expect(fetch).toHaveBeenCalledWith('http://localhost:8000/analyses/12/summary', {
    credentials: 'include',
  })
})

test('shows zero when nothing was introduced', async () => {
  const { container } = openSummary(async () =>
    Response.json({ severities: {}, categories: {} }),
  )

  await screen.findByText('introduced')
  expect(container.textContent).toContain('0 introduced')
})

test.each([{}, { High: 1 }])(
  'marks the counts of a partial analysis',
  async (severities) => {
    openSummary(async () => Response.json({ severities, categories: {} }), true)

    expect(await screen.findByText(/partial.*may be too low/i)).toBeTruthy()
  },
)

test('shows no counts for analyses from before matching was added', async () => {
  const { container } = openSummary(async () => Response.json(null))

  await vi.waitFor(() => expect(container.textContent).toBe(''))
})

test('shows an error from the API', async () => {
  openSummary(async () =>
    Response.json({ detail: 'Analysis not found.' }, { status: 404 }),
  )

  expect((await screen.findByRole('alert')).textContent).toBe('Analysis not found.')
  expect(screen.queryByText(/introduced/)).toBeNull()
})

test('shows an error when the API cannot be reached', async () => {
  openSummary(() => Promise.reject(new Error('offline')))

  expect(await screen.findByRole('alert')).toBeTruthy()
  expect(screen.queryByText(/introduced/)).toBeNull()
})

test('links each count to the findings it counted', async () => {
  openSummary(async () =>
    Response.json({ severities: { High: 2 }, categories: { Security: 2 } }),
  )

  const severity = await screen.findByRole('link', { name: '2 High' })
  expect(severity.getAttribute('href')).toBe('/?severity=High&introduced=true')
  const category = screen.getByRole('link', { name: '2 Security' })
  expect(category.getAttribute('href')).toBe('/?category=Security&introduced=true')
})

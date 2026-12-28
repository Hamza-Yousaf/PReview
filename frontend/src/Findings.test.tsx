import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import Findings from './Findings'

afterEach(cleanup)

function finding(
  id: number,
  severity: string,
  category: string,
  file: string,
  introduced: boolean | null = true,
) {
  return {
    id,
    severity,
    category,
    message: `Problem ${id}`,
    file,
    start_line: 7,
    end_line: 9,
    introduced,
    other_messages: [] as string[],
    package: null as string | null,
    version: null as string | null,
    fixed_version: null as string | null,
    advisory_url: null as string | null,
    advisory_details: null as string | null,
    snippet: 'some code',
    snippet_start: 7,
  }
}

function vulnerability(fixedVersion: string | null) {
  return {
    ...finding(1, 'Critical', 'Dependency', 'web/package-lock.json'),
    start_line: 1,
    end_line: 1,
    package: 'lodash',
    version: '4.17.11',
    fixed_version: fixedVersion,
    advisory_url: 'https://osv.dev/GHSA-1',
  }
}

function openFindings(response: () => Promise<Response>, partial = false) {
  const fetch = vi.fn(response)
  vi.stubGlobal('fetch', fetch)
  const router = createMemoryRouter([
    {
      path: '/',
      element: <Findings analysisId={12} headCommit="abc" partial={partial} />,
    },
  ])
  render(<RouterProvider router={router} />)
  return fetch
}

// Answers each request with the findings that match its filters, like the API
function openWithFilters(search: string, findings: ReturnType<typeof finding>[]) {
  const fetch = vi.fn<(url: string) => Promise<Response>>(async (url) => {
    const filters = [...new URL(url).searchParams]
    return Response.json({
      findings: findings.filter((item) =>
        filters.every(
          ([name, value]) => String(item[name as keyof typeof item]) === value,
        ),
      ),
      files: [...new Set(findings.map((item) => item.file))],
    })
  })
  vi.stubGlobal('fetch', fetch)
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <Findings analysisId={12} headCommit="abc" partial={false} />,
      },
    ],
    { initialEntries: [`/${search}`] },
  )
  render(<RouterProvider router={router} />)
  return { fetch, router }
}

function select(label: string) {
  return screen.getByLabelText<HTMLSelectElement>(label)
}

test('lists findings in the order the API gives', async () => {
  const fetch = openFindings(async () =>
    Response.json({
      findings: [
        finding(1, 'High', 'Security', 'api/users.py'),
        finding(2, 'Medium', 'Bug', 'web/server.ts'),
      ],
      files: ['a.py'],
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

test('shows introduced findings first and collapses existing ones', async () => {
  openFindings(async () =>
    Response.json({
      findings: [
        finding(1, 'High', 'Security', 'a.py', false),
        finding(2, 'High', 'Security', 'b.py', true),
        finding(3, 'Medium', 'Bug', 'c.py', false),
        finding(4, 'Low', 'Bug', 'd.py', true),
        finding(5, 'Low', 'Bug', 'e.py', false),
      ],
      files: ['a.py'],
    }),
  )

  expect(await screen.findByText('Introduced (2)')).toBeTruthy()
  const existing = screen.getByText('Existing (3)').closest('details')!
  expect(existing.open).toBe(false)

  // Each group keeps the order the API gives
  const messages = screen.getAllByText(/^Problem/)
  expect(messages.map((message) => message.textContent)).toEqual(
    [2, 4, 1, 3, 5].map((id) => `Problem ${id}`),
  )
  expect(messages.map((message) => existing.contains(message))).toEqual([
    false,
    false,
    true,
    true,
    true,
  ])
})

test('shows the details of one finding when opened', async () => {
  openFindings(async () =>
    Response.json({
      findings: [
        {
          ...finding(1, 'High', 'Security', 'a.py'),
          other_messages: ['Second message'],
        },
        finding(2, 'High', 'Security', 'b.py'),
      ],
      files: ['a.py', 'b.py'],
    }),
  )

  // The name says which finding it is for
  const button = await screen.findByRole('button', { name: 'Details for a.py:7-9' })
  expect(screen.getByRole('button', { name: 'Details for b.py:7-9' })).toBeTruthy()
  expect(button.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByText('Second message')).toBeNull()

  fireEvent.click(button)
  expect(button.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByText('Second message')).toBeTruthy()
  expect(screen.getAllByRole('region', { name: 'Code' })).toHaveLength(1)
  // The other messages do not count as findings
  expect(screen.getByText('Introduced (2)')).toBeTruthy()

  fireEvent.click(button)
  expect(screen.queryByText('Second message')).toBeNull()
})

test('shows the last line only when there are several', async () => {
  openFindings(async () =>
    Response.json({
      findings: [
        finding(1, 'High', 'Security', 'a.py'),
        { ...finding(2, 'High', 'Security', 'b.py'), end_line: 7 },
      ],
      files: ['a.py'],
    }),
  )

  expect(await screen.findByText('a.py:7-9')).toBeTruthy()
  expect(screen.getByText('b.py:7')).toBeTruthy()
})

test('shows the package, the fix and the advisory', async () => {
  openFindings(async () => Response.json({
    findings: [vulnerability('4.17.12')],
    files: ['a.py'],
  }))

  const item = await screen.findByRole('listitem')

  for (const text of [
    'Critical',
    'Dependency',
    'lodash',
    '4.17.11',
    '4.17.12',
    'Problem 1',
    'web/package-lock.json',
  ]) {
    expect(item.textContent).toContain(text)
  }
  expect(screen.getByRole('button', { name: 'Details for Problem 1' })).toBeTruthy()
  // The problem is not on a line
  expect(item.textContent).not.toContain('package-lock.json:')
  expect(screen.getByRole('link').getAttribute('href')).toBe('https://osv.dev/GHSA-1')
})

test('says so when no fixed version is known', async () => {
  openFindings(async () => Response.json({
    findings: [vulnerability(null)],
    files: ['a.py'],
  }))

  expect(await screen.findByText(/no fixed version/i)).toBeTruthy()
  expect(screen.queryByText(/null/)).toBeNull()
})

test('shows dependency findings from before packages were saved', async () => {
  openFindings(async () =>
    Response.json({
      findings: [finding(1, 'High', 'Dependency', 'uv.lock')],
      files: ['a.py'],
    }),
  )

  expect(await screen.findByText('Problem 1')).toBeTruthy()
  expect(screen.queryByText(/fixed version/i)).toBeNull()
  expect(screen.queryByRole('link')).toBeNull()
})

test('says so when every problem was already there', async () => {
  openFindings(async () =>
    Response.json({
      findings: [finding(1, 'High', 'Security', 'a.py', false)],
      files: ['a.py'],
    }),
  )

  expect(await screen.findByText('Introduced (0)')).toBeTruthy()
  expect(screen.getByText('Existing (1)')).toBeTruthy()
  expect(screen.getByText(/introduced no problems/i)).toBeTruthy()
})

test('counts zero existing findings', async () => {
  openFindings(async () =>
    Response.json({
      findings: [finding(1, 'High', 'Security', 'a.py', true)],
      files: ['a.py'],
    }),
  )

  expect(await screen.findByText('Introduced (1)')).toBeTruthy()
  expect(screen.getByText('Existing (0)')).toBeTruthy()
})

test.each([true, false])(
  'does not call an empty group clean when partial',
  async (introduced) => {
    openFindings(
      async () =>
        Response.json({
          findings: [finding(1, 'High', 'Security', 'a.py', introduced)],
          files: ['a.py'],
        }),
      true,
    )

    expect(await screen.findByText('Problem 1')).toBeTruthy()
    expect(screen.queryByText(/pull request introduced no problems/i)).toBeNull()
    expect(screen.queryByText(/no existing problems remain/i)).toBeNull()
    expect(screen.getByText(/other analyzers found no/i)).toBeTruthy()
  },
)

test('does not group findings from before matching was added', async () => {
  openFindings(async () =>
    Response.json({
      findings: [finding(1, 'High', 'Security', 'a.py', null)],
      files: ['a.py'],
    }),
  )

  expect((await screen.findByText('Problem 1')).closest('details')).toBeNull()
  expect(screen.queryByText(/^(Introduced|Existing) \(/)).toBeNull()
  expect(screen.getByText(/new analysis/i)).toBeTruthy()
})

test('says so when nothing was found', async () => {
  openFindings(async () => Response.json({ findings: [], files: [] }))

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

const several = [
  finding(1, 'High', 'Security', 'a.py'),
  finding(2, 'Low', 'Bug', 'src/b & c.ts'),
  finding(3, 'Low', 'Security', 'a.py', false),
]

test('reads the filters from the URL', async () => {
  const { fetch } = openWithFilters('?severity=Low&introduced=true', several)

  expect(await screen.findByText('Problem 2')).toBeTruthy()
  expect(screen.queryByText('Problem 1')).toBeNull()
  expect(fetch.mock.lastCall?.[0]).toBe(
    'http://localhost:8000/analyses/12/findings?severity=Low&introduced=true',
  )
  expect(select('Severity').value).toBe('Low')
  expect(select('Group').value).toBe('true')
  expect(select('Category').value).toBe('')
})

test.each([
  ['Severity', 'High', '?severity=High', [1]],
  ['Category', 'Security', '?category=Security', [1, 3]],
  ['File', 'src/b & c.ts', '?file=src%2Fb+%26+c.ts', [2]],
  ['Group', 'false', '?introduced=false', [3]],
])('filters by %s and keeps it in the URL', async (label, value, search, expected) => {
  const { router } = openWithFilters('', several)
  await screen.findByText('Problem 1')

  fireEvent.change(select(label), { target: { value } })

  await vi.waitFor(() => {
    const messages = screen.getAllByText(/^Problem/).map((item) => item.textContent)
    expect(messages).toEqual(expected.map((id) => `Problem ${id}`))
  })
  expect(router.state.location.search).toBe(search)
})

test('combines filters, goes back and clears them', async () => {
  const { router } = openWithFilters('?severity=Low', several)
  await screen.findByText('Problem 2')

  fireEvent.change(select('Category'), { target: { value: 'Security' } })
  await vi.waitFor(() => expect(screen.queryByText('Problem 2')).toBeNull())
  expect(router.state.location.search).toBe('?severity=Low&category=Security')

  await router.navigate(-1)
  expect(await screen.findByText('Problem 2')).toBeTruthy()
  expect(select('Category').value).toBe('')

  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
  expect(await screen.findByText('Problem 1')).toBeTruthy()
  expect(router.state.location.search).toBe('')
  expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull()
})

test('does not call the code clean when the filters match nothing', async () => {
  openWithFilters('?severity=Critical', several)

  expect(await screen.findByText('No findings match these filters.')).toBeTruthy()
  expect(screen.queryByText(/no problems/i)).toBeNull()
  // The filters can still be changed
  expect(select('Severity').value).toBe('Critical')
})

test.each(['?category=Bug', '?category=Security&file=a.py&severity=Low'])(
  'does not call a group clean when it is filtered',
  async (search) => {
    openWithFilters(search, several)

    expect(await screen.findByText(/^Problem/)).toBeTruthy()
    expect(screen.queryByText(/no problems|no existing problems/i)).toBeNull()
    expect(screen.getByText(/match these filters/)).toBeTruthy()
  },
)

test('only shows the chosen group, already open', async () => {
  openWithFilters('?introduced=false', several)

  const details = (await screen.findByText('Existing (1)')).closest('details')!
  expect(details.open).toBe(true)
  expect(screen.queryByText(/^Introduced \(/)).toBeNull()
})

test('shows a filter for a file that is not in this analysis', async () => {
  openWithFilters('?file=gone.py', several)

  expect(await screen.findByText('No findings match these filters.')).toBeTruthy()
  expect(select('File').value).toBe('gone.py')
})

test('explains a filter that is not valid', async () => {
  // The API describes these errors with a list instead of text
  openFindings(async () => Response.json({ detail: [{ msg: 'Bad' }] }, { status: 422 }))

  expect((await screen.findByRole('alert')).textContent).toContain('filters')
})

test('ignores a slow answer for older filters', async () => {
  let answerFirst: (response: Response) => void = () => {}
  const answers = [
    Promise.resolve(Response.json({ findings: several, files: ['a.py'] })),
    new Promise<Response>((resolve) => (answerFirst = resolve)),
    Promise.resolve(Response.json({ findings: [several[1]], files: ['a.py'] })),
  ]
  openFindings(() => answers.shift()!)
  await screen.findByText('Problem 1')

  fireEvent.change(select('Severity'), { target: { value: 'High' } })
  fireEvent.change(select('Severity'), { target: { value: 'Low' } })
  await screen.findByText('Problem 2')
  answerFirst(Response.json({ findings: [several[0]], files: ['a.py'] }))
  await new Promise((resolve) => setTimeout(resolve, 20))

  expect(screen.getByText('Problem 2')).toBeTruthy()
  expect(screen.queryByText('Problem 1')).toBeNull()
})

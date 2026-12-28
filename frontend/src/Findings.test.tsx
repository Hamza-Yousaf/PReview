import { cleanup, render, screen } from '@testing-library/react'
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
  render(<Findings analysisId={12} partial={partial} />)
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

test('keeps the messages of other rules behind a toggle', async () => {
  openFindings(async () =>
    Response.json({
      findings: [
        {
          ...finding(1, 'High', 'Security', 'a.py'),
          other_messages: ['Second message', 'Third message'],
        },
      ],
    }),
  )

  const toggle = (await screen.findByText('2 more messages')).closest('details')!
  expect(toggle.open).toBe(false)
  expect(toggle.textContent).toContain('Second message')
  expect(toggle.textContent).toContain('Third message')
  expect(toggle.contains(screen.getByText('Problem 1'))).toBe(false)
  // The other messages do not count as findings
  expect(screen.getByText('Introduced (1)')).toBeTruthy()
})

test('uses the singular for one other message', async () => {
  openFindings(async () =>
    Response.json({
      findings: [
        { ...finding(1, 'High', 'Security', 'a.py'), other_messages: ['Second'] },
      ],
    }),
  )

  expect(await screen.findByText('1 more message')).toBeTruthy()
})

test('has no toggle without other messages', async () => {
  openFindings(async () =>
    Response.json({ findings: [finding(1, 'High', 'Security', 'a.py')] }),
  )

  await screen.findByText('Problem 1')
  expect(screen.queryByText(/more message/)).toBeNull()
})

test('shows the last line only when there are several', async () => {
  openFindings(async () =>
    Response.json({
      findings: [
        finding(1, 'High', 'Security', 'a.py'),
        { ...finding(2, 'High', 'Security', 'b.py'), end_line: 7 },
      ],
    }),
  )

  expect(await screen.findByText('a.py:7-9')).toBeTruthy()
  expect(screen.getByText('b.py:7')).toBeTruthy()
})

test('shows the package, the fix and the advisory', async () => {
  openFindings(async () => Response.json({ findings: [vulnerability('4.17.12')] }))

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
  // The problem is not on a line
  expect(item.textContent).not.toContain('package-lock.json:')
  expect(screen.getByRole('link').getAttribute('href')).toBe('https://osv.dev/GHSA-1')
})

test('says so when no fixed version is known', async () => {
  openFindings(async () => Response.json({ findings: [vulnerability(null)] }))

  expect(await screen.findByText(/no fixed version/i)).toBeTruthy()
  expect(screen.queryByText(/null/)).toBeNull()
})

test('shows dependency findings from before packages were saved', async () => {
  openFindings(async () =>
    Response.json({ findings: [finding(1, 'High', 'Dependency', 'uv.lock')] }),
  )

  expect(await screen.findByText('Problem 1')).toBeTruthy()
  expect(screen.queryByText(/fixed version/i)).toBeNull()
  expect(screen.queryByRole('link')).toBeNull()
})

test('says so when every problem was already there', async () => {
  openFindings(async () =>
    Response.json({ findings: [finding(1, 'High', 'Security', 'a.py', false)] }),
  )

  expect(await screen.findByText('Introduced (0)')).toBeTruthy()
  expect(screen.getByText('Existing (1)')).toBeTruthy()
  expect(screen.getByText(/introduced no problems/i)).toBeTruthy()
})

test('counts zero existing findings', async () => {
  openFindings(async () =>
    Response.json({ findings: [finding(1, 'High', 'Security', 'a.py', true)] }),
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
    Response.json({ findings: [finding(1, 'High', 'Security', 'a.py', null)] }),
  )

  expect((await screen.findByText('Problem 1')).closest('details')).toBeNull()
  expect(screen.queryByText(/^(Introduced|Existing) \(/)).toBeNull()
  expect(screen.getByText(/new analysis/i)).toBeTruthy()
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

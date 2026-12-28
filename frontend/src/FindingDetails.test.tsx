import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, test } from 'vitest'
import FindingDetails from './FindingDetails'

afterEach(cleanup)

const finding = {
  id: 1,
  severity: 'High' as const,
  category: 'Security',
  message: 'User input in a query',
  other_messages: [] as string[],
  file: 'api/users.py',
  start_line: 8,
  end_line: 9,
  introduced: true,
  package: null as string | null,
  version: null as string | null,
  fixed_version: null,
  advisory_url: null,
  advisory_details: null as string | null,
  snippet: 'def find(name):\n    query = name\n    run(query)\n    return 1',
  snippet_start: 7 as number | null,
}

function showDetails(changes: Partial<typeof finding> = {}) {
  const { container } = render(
    <MemoryRouter initialEntries={['/repos/octocat/website/pulls/5']}>
      <Routes>
        <Route
          path="/repos/:owner/:name/pulls/:number"
          element={
            <FindingDetails finding={{ ...finding, ...changes }} headCommit="abc123" />
          }
        />
      </Routes>
    </MemoryRouter>,
  )
  return container
}

// Every line starts with its number
function highlighted(container: HTMLElement) {
  return [...container.querySelectorAll('.affected')].map((line) =>
    parseInt(line.textContent),
  )
}

test('shows the code with the affected lines highlighted', () => {
  const container = showDetails()

  const code = screen.getByRole('region', { name: 'Code' })
  for (const text of ['def find(name):', 'query = name', 'run(query)', 'return 1']) {
    expect(code.textContent).toContain(text)
  }
  expect(code.textContent).toMatch(/^7def/)
  expect(highlighted(container)).toEqual([8, 9])
  expect(screen.queryByText(/continues/)).toBeNull()
  // A keyboard can scroll it
  expect(code.tabIndex).toBe(0)
})

test('colors the code', () => {
  const container = showDetails()

  const keyword = [...container.querySelectorAll('span')].find(
    (span) => span.textContent === 'def',
  )
  expect(keyword?.style.color).toBeTruthy()
})

test('shows code in an unknown language without colors', () => {
  const container = showDetails({ file: 'main.unknown' })

  expect(container.textContent).toContain('def find(name):')
  expect(highlighted(container)).toEqual([8, 9])
})

test('says so when the snippet ends before the finding', () => {
  const container = showDetails({ end_line: 40 })

  expect(highlighted(container)).toEqual([8, 9, 10])
  expect(screen.getByText('The affected code continues to line 40.')).toBeTruthy()
})

test('older snippets start at the first affected line', () => {
  const container = showDetails({ snippet_start: null, snippet: 'a\nb' })

  expect(highlighted(container)).toEqual([8, 9])
})

test.each([
  [{}, 'api/users.py#L8-L9'],
  [{ end_line: 8 }, 'api/users.py#L8'],
  [{ file: 'src/a b#1.ts' }, 'src/a%20b%231.ts#L8-L9'],
  // A vulnerable package is not on a line
  [{ package: 'lodash', version: '1.0', snippet: '' }, 'api/users.py'],
])('links to the analyzed commit on GitHub', (changes, path) => {
  showDetails(changes)

  expect(screen.getByRole('link', { name: 'View on GitHub' }).getAttribute('href')).toBe(
    `https://github.com/octocat/website/blob/abc123/${path}`,
  )
})

test('shows the messages of the other rules', () => {
  showDetails({ other_messages: ['Second message', 'Third message'] })

  const items = screen.getAllByRole('listitem').map((item) => item.textContent)
  expect(items).toEqual(['Second message', 'Third message'])
})

test('explains a vulnerable package without showing code', () => {
  showDetails({
    package: 'lodash',
    snippet: '',
    snippet_start: null,
    advisory_details: 'A **long** explanation <img src="x">',
  })

  expect(screen.getByText('long').tagName).toBe('STRONG')
  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.queryByRole('region', { name: 'Code' })).toBeNull()
})

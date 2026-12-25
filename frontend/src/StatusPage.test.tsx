import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import StatusPage from './StatusPage'

test('shows the status from the API', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ api: 'ok', database: 'error' })),
  )

  render(<StatusPage />)

  expect(await screen.findByText('ok')).toBeTruthy()
  expect(screen.getByText('error')).toBeTruthy()
})

test('shows an error when the API is down', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')))

  render(<StatusPage />)

  expect(await screen.findByText('error')).toBeTruthy()
  expect(screen.getByText('unknown')).toBeTruthy()
})

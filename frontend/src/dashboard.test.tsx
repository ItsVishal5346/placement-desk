// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { DashboardPage } from './dashboard'
import { api } from './api'

vi.mock('./auth-context', () => ({ useAuth: () => ({ user: { role: 'student' } }) }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('shows loading, recovers from a failed request and explains empty student lists', async () => {
  const get = vi.spyOn(api, 'get').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
    data: {
      profile: { user: { approval: 'approved' }, required_missing: ['College'], files: [], completion: 50 },
      recommended: [], interviews: [], applications: [], metrics: {},
    },
  })
  render(<MemoryRouter><DashboardPage /></MemoryRouter>)
  expect(screen.getByRole('status', { name: 'Loading content' })).toBeDefined()
  expect(await screen.findByRole('alert')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('No upcoming interviews')).toBeDefined()
  expect(screen.getByText('No new eligible jobs')).toBeDefined()
  expect(screen.getByText('No applications yet')).toBeDefined()
  expect(screen.getByText('Finish required details').getAttribute('href')).toBe('/profile?tab=academics')
  expect(screen.getByText('Upload resume').getAttribute('href')).toBe('/profile?tab=files')
  expect(get).toHaveBeenCalledTimes(2)
})

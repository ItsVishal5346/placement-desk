// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AxiosError } from 'axios'
import { AuthProvider, useAuth } from './auth-context'
import { api, getToken, setToken } from './api'
import { FeedbackProvider } from './feedback'
import { RequireRole, Shell } from './shell'
import { FieldsForm, SelectFilter, UploadForm } from './ui'

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('workspace controls', () => {
  it('submits numeric filters with an explicit value and preserves blank input', async () => {
    const save = vi.fn(async () => {})
    render(<FieldsForm fields={[{ key: 'minimum', label: 'Minimum package', type: 'number', min: 0 },
      { key: 'maximum', label: 'Maximum package', type: 'number' }]} save={save} submit="Apply filters" />)
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Minimum package' }), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ minimum: 0, maximum: null }))
  })

  it('shows a status filter using its stored API value', () => {
    const update = vi.fn()
    render(<SelectFilter title="Stages" value="" update={update} options={['under_review', 'shortlisted']} />)
    fireEvent.change(screen.getByLabelText('Stages'), { target: { value: 'under_review' } })
    expect(update).toHaveBeenCalledWith('under_review')
  })

  it('preserves entered values and allows a failed form to be retried', async () => {
    const save = vi.fn<(values: { position?: unknown }) => Promise<void>>()
      .mockRejectedValueOnce(new Error('temporary failure')).mockResolvedValueOnce(undefined)
    render(<FieldsForm fields={[{ key: 'position', label: 'Position', required: true }]} save={save} />)
    const field = screen.getByRole('textbox', { name: 'Position' }) as HTMLInputElement
    fireEvent.change(field, { target: { value: 'Graduate associate' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('alert')).toBeDefined()
    expect(field.value).toBe('Graduate associate')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('only displays an upload success toast after the API accepts the file', async () => {
    const put = vi.spyOn(api, 'put').mockRejectedValueOnce(new Error('upload failed')).mockResolvedValueOnce({})
    const saved = vi.fn()
    render(<FeedbackProvider><UploadForm endpoint="/files/student/resume" label="Resume" accept=".pdf" saved={saved} /></FeedbackProvider>)
    const form = screen.getByRole('button', { name: 'Upload' }).closest('form')!
    fireEvent.submit(form)
    expect(await screen.findByRole('alert')).toBeDefined()
    expect(screen.queryByText('Upload saved.')).toBeNull()
    expect(saved).not.toHaveBeenCalled()
    fireEvent.submit(form)
    expect(await screen.findByText('Upload saved.')).toBeDefined()
    expect(put).toHaveBeenCalledTimes(2)
    expect(saved).toHaveBeenCalledOnce()
  })

  it('clears an expired token and redirects to sign in', async () => {
    setToken('expired-session')
    const original = api.defaults.adapter
    api.defaults.adapter = async config => {
      throw new AxiosError('Expired', 'ERR_BAD_REQUEST', config, undefined, {
        config, data: {}, status: 401, statusText: 'Unauthorized', headers: {},
      })
    }
    function SignIn() {
      return <h1>{useAuth().sessionExpired ? 'Session ended' : 'Sign in'}</h1>
    }
    try {
      render(<MemoryRouter initialEntries={['/placements']}><AuthProvider><Routes>
        <Route element={<Shell />}><Route path="/placements" element={<h1>Private history</h1>} /></Route>
        <Route path="/login" element={<SignIn />} />
      </Routes></AuthProvider></MemoryRouter>)
      expect(await screen.findByRole('heading', { name: 'Session ended' })).toBeDefined()
      expect(getToken()).toBeNull()
      expect(screen.queryByText('Private history')).toBeNull()
    } finally {
      api.defaults.adapter = original
    }
  })

  it('redirects a signed-out visitor away from an administrative route', async () => {
    render(<MemoryRouter initialEntries={['/students']}><AuthProvider><Routes>
      <Route element={<RequireRole roles={['admin']} />}>
        <Route path="/students" element={<h1>Student directory</h1>} />
      </Route>
      <Route path="/dashboard" element={<h1>Workspace landing</h1>} />
    </Routes></AuthProvider></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Workspace landing' })).toBeDefined()
    expect(screen.queryByText('Student directory')).toBeNull()
  })
})


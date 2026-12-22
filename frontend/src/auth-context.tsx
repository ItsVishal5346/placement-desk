import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { api, getToken, message, setToken } from './api'
import type { User } from './types'

interface AuthContext {
  user: User | null
  checking: boolean
  restoreError: string
  sessionExpired: boolean
  restore: () => void
  login: (email: string, password: string) => Promise<User>
  logout: () => Promise<void>
  updateUser: (updated: User) => void
}

const Auth = createContext<AuthContext | null>(null)
export const useAuth = () => useContext(Auth)!

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(() => !!getToken())
  const [restoreError, setRestoreError] = useState('')
  const [sessionExpired, setSessionExpired] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const signedOut = () => {
      setUser(null)
      setRestoreError('')
      setSessionExpired(true)
    }
    window.addEventListener('placement:signed-out', signedOut)
    if (getToken()) {
      api.get<User>('/auth/me', { signal: controller.signal }).then(response => {
        if (!controller.signal.aborted) setUser(response.data)
      }).catch(error => {
        if (!controller.signal.aborted && getToken()) setRestoreError(message(error))
      }).finally(() => {
        if (!controller.signal.aborted) setChecking(false)
      })
    } else {
      setChecking(false)
    }
    return () => {
      controller.abort()
      window.removeEventListener('placement:signed-out', signedOut)
    }
  }, [attempt])

  return <Auth.Provider value={{
    user, checking, restoreError, sessionExpired,
    updateUser: updated => setUser(current => current?.id === updated.id ? updated : current),
    restore: () => { setRestoreError(''); setChecking(true); setAttempt(current => current + 1) },
    login: async (email, password) => {
      const response = await api.post<{ access_token: string; user: User }>('/auth/login', { email, password })
      setToken(response.data.access_token)
      setSessionExpired(false)
      setRestoreError('')
      setUser(response.data.user)
      return response.data.user
    },
    logout: async () => {
      await api.post('/auth/logout')
      setToken(null)
      setUser(null)
    },
  }}>{children}</Auth.Provider>
}


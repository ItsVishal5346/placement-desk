import axios from 'axios'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import type { Page } from './types'

const tokenKey = 'placement-desk.session'
export const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL || '/api', timeout: 25000 })
export const getToken = () => sessionStorage.getItem(tokenKey)

export function setToken(token: string | null) {
  if (token) sessionStorage.setItem(tokenKey, token)
  else sessionStorage.removeItem(tokenKey)
}

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.set('Authorization', 'Bearer ' + token)
  return config
})
api.interceptors.response.use(null, error => {
  const usedToken = error.config?.headers?.get?.('Authorization')
  if (error.response?.status === 401 && usedToken && usedToken === 'Bearer ' + getToken()
      && error.config?.url !== '/auth/login') {
    setToken(null)
    window.dispatchEvent(new Event('placement:signed-out'))
  }
  return Promise.reject(error)
})

export function message(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      const details = detail.flatMap(item => {
        if (!item || typeof item.msg !== 'string') return []
        const field = Array.isArray(item.loc) ? item.loc.slice(1).join(' / ').replaceAll('_', ' ') : ''
        return [(field ? field + ' — ' : '') + item.msg]
      })
      if (details.length) return details.join('. ')
    }
    if (!error.response) return 'The placement portal is unavailable. Check your connection and try again.'
  }
  return 'The request could not be completed. Please try again.'
}

export function useResource<T>(path: string | null) {
  const [result, setResult] = useState<{ path: string; version: number; data?: T; error?: string }>()
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion(value => value + 1), [])
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api.get<T>(path, { signal: controller.signal }).then(response => {
      if (!controller.signal.aborted) setResult({ path, version, data: response.data })
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ path, version, error: message(error) })
    })
    return () => controller.abort()
  }, [path, version])
  const current = result?.path === path ? result : undefined
  return { data: current?.data, error: current?.error, loading: !!path && current?.version !== version, reload }
}

export function useListing<T>(endpoint: string, params: Record<string, string> = {}) {
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const filterKey = JSON.stringify(params)
  const [lastFilter, setLastFilter] = useState(filterKey)
  if (lastFilter !== filterKey) {
    setLastFilter(filterKey)
    setPage(1)
  }
  const url = new URLSearchParams({ ...params, page: String(page), q: query })
  for (const [key, value] of [...url.entries()]) if (!value) url.delete(key)
  const resource = useResource<Page<T>>(endpoint + '?' + url.toString())
  const total = resource.data?.total
  const limit = resource.data?.limit
  useEffect(() => {
    if (total !== undefined && limit) {
      const available = Math.max(1, Math.ceil(total / limit))
      if (page > available) setPage(available)
    }
  }, [page, total, limit])
  const clearSearch = () => { setPage(1); setSearch(''); setQuery('') }
  return { ...resource, page, setPage, search, setSearch, query, clearSearch, submitSearch: (event: FormEvent) => {
    event.preventDefault()
    setPage(1)
    setQuery(search.trim())
  } }
}

export function localDateTime(value?: string | null) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export function displayDate(value?: string | null, time = false) {
  if (!value) return '—'
  const date = new Date(value.length === 10 ? value + 'T12:00:00' : value)
  return date.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
    ...(time ? { hour: 'numeric', minute: '2-digit' } : {}),
  })
}

export function humanize(value?: string | null) {
  if (!value) return '—'
  return value.replaceAll('_', ' ').replaceAll('.', ' ').replace(/\b\w/g, char => char.toUpperCase())
}

export function ctc(value?: number | null) {
  return value == null ? '—' : '₹' + value.toLocaleString('en-IN') + ' LPA'
}

export async function download(path: string, name: string) {
  const data = await readFile(path)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(data)
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export async function readFile(path: string, signal?: AbortSignal) {
  try {
    const response = await api.get<Blob>(path, { responseType: 'blob', signal })
    return response.data
  } catch (cause) {
    if (axios.isAxiosError(cause) && cause.response?.data instanceof Blob) {
      try { cause.response.data = JSON.parse(await cause.response.data.text()) }
      catch { /* Retain the existing fallback when the response is not JSON. */ }
    }
    throw cause
  }
}


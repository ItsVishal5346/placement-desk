import { Component, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CheckCircle2, CircleAlert, RotateCcw, X } from 'lucide-react'

const ToastContext = createContext<(message: string) => void>(() => {})
export const useToast = () => useContext(ToastContext)

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; message: string }[]>([])
  const sequence = useRef(0)
  const timers = useRef(new Map<number, number>())
  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setItems(current => current.filter(item => item.id !== id))
  }, [])
  const push = useCallback((message: string) => {
    const id = ++sequence.current
    setItems(current => [...current, { id, message }].slice(-3))
    timers.current.set(id, window.setTimeout(() => dismiss(id), 6000))
  }, [dismiss])
  useEffect(() => {
    const scheduled = timers.current
    return () => { scheduled.forEach(id => window.clearTimeout(id)); scheduled.clear() }
  }, [])
  return <ToastContext.Provider value={push}>{children}
    <div className="toast-region" aria-live="polite" aria-relevant="additions">
      {items.map(item => <div className="toast" key={item.id}><CheckCircle2 size={20} aria-hidden />
        <span>{item.message}</span><button className="icon-button" aria-label="Dismiss notification" onClick={() => dismiss(item.id)}><X size={16} /></button>
      </div>)}
    </div>
  </ToastContext.Provider>
}

export class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <section className="panel page-error" role="alert">
      <span className="metric-icon orange"><CircleAlert size={22} aria-hidden /></span>
      <h1>This page could not load</h1><p>Reload to try again.</p>
      <button className="btn btn-primary" onClick={() => window.location.reload()}><RotateCcw size={16} /> Reload page</button>
    </section>
  }
}


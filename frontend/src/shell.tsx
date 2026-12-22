import { useEffect, useRef, useState } from 'react'
import {
  Bell, BriefcaseBusiness, Building2, CalendarDays, ChartNoAxesCombined, ChevronRight, ClipboardList, FileCheck2,
  FileClock, LayoutDashboard, LogOut, MapPin, Menu, Settings2, ShieldCheck, UserRound, Users, X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api, message } from './api'
import { useAuth } from './auth-context'
import { PageErrorBoundary } from './feedback'
import type { Notice, Page, Role } from './types'
import { Alert, Brand, Loading, roleNames } from './ui'

type NavItem = [path: string, label: string, icon: LucideIcon]
type NavGroup = { label: string; links: NavItem[] }
const overview: NavItem = ['/dashboard', 'Overview', LayoutDashboard]
const inbox: NavItem = ['/notifications', 'Notifications', Bell]
const navigation: Record<Role, NavGroup[]> = {
  admin: [
    { label: 'Placement', links: [overview, ['/students', 'Students', Users], ['/companies', 'Companies', Building2],
      ['/jobs', 'Job openings', BriefcaseBusiness], ['/applications', 'Applications', ClipboardList],
      ['/interviews', 'Interviews', CalendarDays], ['/placements', 'Placement history', FileCheck2]] },
    { label: 'Operations', links: [['/visits', 'Company visits', MapPin], ['/reports', 'Reports', ChartNoAxesCombined], inbox] },
    { label: 'Administration', links: [['/users', 'Users and roles', ShieldCheck], ['/audit', 'Audit log', FileClock]] },
  ],
  student: [
    { label: 'My placement', links: [overview, ['/jobs', 'Explore jobs', BriefcaseBusiness],
      ['/applications', 'My applications', ClipboardList], ['/interviews', 'Interview schedule', CalendarDays],
      ['/placements', 'Placement history', FileCheck2], inbox] },
    { label: 'Account', links: [['/profile', 'My profile', UserRound], ['/settings', 'Settings', Settings2]] },
  ],
  company: [
    { label: 'Hiring', links: [overview, ['/jobs', 'Job requirements', BriefcaseBusiness],
      ['/applications', 'Applicants', ClipboardList], ['/interviews', 'Interviews', CalendarDays],
      ['/placements', 'Hiring history', FileCheck2]] },
    { label: 'Company', links: [['/company-profile', 'Company profile', Building2], ['/visits', 'Company visits', MapPin], inbox] },
  ],
}

export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth()
  return user && roles.includes(user.role) ? <Outlet /> : <Navigate to="/dashboard" replace />
}

export function Shell() {
  const { user, checking, restoreError, restore, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const mobile = useRef<HTMLDialogElement>(null)
  const [menu, setMenu] = useState(false)
  const [error, setError] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)
  const [unread, setUnread] = useState(0)
  const userId = user?.id

  useEffect(() => {
    if (!userId) return
    const control = new AbortController()
    const refresh = () => {
      api.get<Page<Notice>>('/notifications?limit=1', { signal: control.signal })
        .then(response => setUnread(response.data.unread || 0)).catch(() => {})
    }
    refresh()
    window.addEventListener('placement:notifications-changed', refresh)
    return () => {
      control.abort()
      window.removeEventListener('placement:notifications-changed', refresh)
    }
  }, [userId, location.pathname])

  useEffect(() => {
    if (!menu) return
    const drawer = mobile.current
    drawer?.showModal()
    const desktop = window.matchMedia('(min-width: 821px)')
    const onResize = () => { if (desktop.matches) setMenu(false) }
    desktop.addEventListener('change', onResize)
    return () => { drawer?.close(); desktop.removeEventListener('change', onResize) }
  }, [menu])

  if (checking) return <div className="session-state"><Loading /></div>
  if (restoreError) return <div className="session-state">
    <Alert>{restoreError}<button className="btn btn-plain" onClick={restore}>Retry session check</button></Alert>
  </div>
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />

  const groups = navigation[user.role]
  const current = groups.flatMap(group => group.links).find(([path]) => location.pathname === path || location.pathname.startsWith(path + '/'))?.[1]
    ?? (location.pathname === '/email-events' ? 'Email delivery' : 'Workspace')
  const initials = user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  const closeMenu = () => setMenu(false)
  const sidebar = (drawer = false) => <>
    <div className="sidebar-brand"><Brand to="/dashboard" onClick={closeMenu} />
      {drawer && <button className="icon-button mobile-close" onClick={closeMenu} aria-label="Close menu"><X size={20} /></button>}</div>
    <div className="side-role"><ShieldCheck size={16} aria-hidden /><span>{roleNames[user.role]}</span></div>
    <nav aria-label={roleNames[user.role] + ' navigation'}>{groups.map(group => <div className="nav-group" key={group.label}>
      <p>{group.label}</p>{group.links.map(([path, label, Icon]) => <NavLink to={path} key={path}
        className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')} onClick={closeMenu}>
        <Icon size={17} aria-hidden /><span>{label}</span>{path === '/notifications' && unread > 0 && <small>{unread > 99 ? '99+' : unread}</small>}
      </NavLink>)}
    </div>)}</nav>
    <div className="sidebar-account"><span className="avatar">{initials}</span><span><strong>{user.name}</strong><small>{roleNames[user.role]}</small></span>
      <button className="icon-button" aria-label="Sign out" title="Sign out" disabled={loggingOut} onClick={async () => {
        setLoggingOut(true)
        try { await logout(); closeMenu(); navigate('/login', { replace: true }) }
        catch (cause) { closeMenu(); setError(message(cause)) } finally { setLoggingOut(false) }
      }}><LogOut size={17} /></button></div>
  </>

  return <div className="workspace">
    <a href="#main-content" className="skip-link">Skip to content</a>
    <aside className="sidebar" aria-label="Workspace navigation">{sidebar()}</aside>
    {menu && <dialog className="sidebar sidebar-drawer" ref={mobile} aria-label="Workspace navigation"
      onCancel={event => { event.preventDefault(); closeMenu() }}>{sidebar(true)}</dialog>}
    <div className="workspace-main"><header className="topbar">
      <div className="breadcrumbs"><button aria-label="Open menu" aria-expanded={menu} className="icon-button menu-button" onClick={() => setMenu(true)}><Menu size={21} /></button>
        <Link className="breadcrumb-home" to="/dashboard">Workspace</Link><ChevronRight size={14} aria-hidden /><strong>{current}</strong></div>
      <div className="topbar-tools"><Link to="/notifications" className="icon-button top-notice" aria-label={'Notifications, ' + unread + ' unread'}>
        <Bell size={19} />{unread > 0 && <span />}</Link>
        <span className="avatar" title={user.name}>{initials}</span></div>
    </header><main className="content" id="main-content" tabIndex={-1}>{error && <Alert>{error}</Alert>}
      <PageErrorBoundary key={location.pathname}><Outlet /></PageErrorBoundary></main></div>
  </div>
}


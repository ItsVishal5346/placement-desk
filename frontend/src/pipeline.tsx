import { Link } from 'react-router-dom'
import { humanize } from './api'
import type { Dashboard } from './types'

export function Pipeline({ data, active }: { data: Dashboard; active?: string }) {
  const stages = [{ name: '', value: data.metrics.applications }, ...(data.stages ?? [])]
  return <nav className="pipeline" aria-label="Company application stages">
    {stages.map(({name, value}) => <Link key={name} aria-current={active === name ? 'page' : undefined}
      to={name ? '/applications?status=' + name : '/applications'}>
      {name === 'hr_contacted' ? 'HR contacted' : name ? humanize(name) : 'All'}
      <strong>{value}</strong>
    </Link>)}
  </nav>
}

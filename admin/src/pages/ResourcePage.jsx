import { useEffect, useState } from 'react'
import { useAuth } from '@cineverse/shared/auth'
import { adminRepository } from '@cineverse/shared/admin-repository'
import { apiRequest } from '@cineverse/shared/request'
import { apiBaseUrl } from '@cineverse/shared/api'
import { Loader } from '../components/Loader'

const resources = {
  dashboard: { title: 'Dashboard', load: () => apiRequest('get', '/admin/dashboard') },
  users: { title: 'Users', load: page => adminRepository.getUsers({ page, limit: 25 }) },
  jobs: { title: 'Import jobs', load: page => adminRepository.getImportJobs({ page, limit: 25 }) },
  audit: { title: 'Audit logs', load: page => apiRequest('get', '/admin/audit-logs', { params: { page, limit: 25 } }) },
  health: { title: 'System health', load: () => apiRequest('get', new URL(apiBaseUrl, window.location.origin).origin + '/health/ready') },
}
const labels = { users: 'Total users', activeUsers: 'Active users', movies: 'Movies', series: 'Series', drafts: 'Drafts', pendingImports: 'Pending imports', failedImports: 'Failed imports' }

function display(value) {
  if (value == null) return '—'
  if (Array.isArray(value)) return value.map(item => typeof item === 'object' ? item.role?.name || item.name || '' : item).filter(Boolean).join(', ')
  if (typeof value === 'object') return Object.entries(value).map(([key, val]) => key + ': ' + (typeof val === 'object' ? JSON.stringify(val) : String(val))).join(' · ')
  return String(value)
}

export function ResourcePage({ resource }) {
  const { user } = useAuth()
  const [page, setPage] = useState(1)
  const [state, setState] = useState({ loading: true })
  const [revision, setRevision] = useState(0)
  const config = resources[resource]
  useEffect(() => { setPage(1) }, [resource])
  useEffect(() => {
    if (!config) return undefined
    let active = true
    setState({ loading: true })
    config.load(page).then(result => {
      if (active) setState(result.success ? { data: result.data } : { error: result.message || 'Request failed.' })
    }).catch(() => { if (active) setState({ error: 'Unable to load this information.' }) })
    return () => { active = false }
  }, [config, page, revision])
  if (resource === 'profile') return <section><span className="eyebrow">Account</span><h1>Profile</h1><dl className="resource-details">
    <div><dt>Name</dt><dd>{user?.name || '—'}</dd></div><div><dt>Email</dt><dd>{user?.email || '—'}</dd></div>
  </dl></section>
  if (!config) return null
  const items = state.data?.items || []
  const pages = state.data?.pagination?.pages || 1
  async function changeStatus(item) {
    const status = item.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
    if (!window.confirm('Change this account to ' + status.toLowerCase() + '?')) return
    const result = await adminRepository.setUserStatus(item.id, status)
    if (!result.success) { setState(old => ({ ...old, actionError: result.message })); return }
    setRevision(n => n + 1)
  }
  const columns = resource === 'users' ? ['name','email','status','userRoles'] : resource === 'jobs' ? ['id','status','createdAt'] : ['action','actor','createdAt']
  return <section><div className="resource-heading"><div><span className="eyebrow">Administration</span><h1>{config.title}</h1></div>
    <button className="button button-secondary" onClick={() => setRevision(n => n + 1)}>Refresh</button></div>
    {state.loading ? <Loader /> : state.error ? <p role="alert">{state.error}</p> :
      resource === 'dashboard' || resource === 'health' ? <dl className="resource-details">{Object.entries(state.data || {}).map(([key,value]) => <div key={key}><dt>{labels[key] || key}</dt><dd>{display(value)}</dd></div>)}</dl> :
      items.length ? <div className="resource-table"><table><thead><tr>{columns.map(key => <th key={key}>{key}</th>)}{resource === 'users' && <th>Action</th>}</tr></thead>
      <tbody>{items.map(item => <tr key={item.id}>{columns.map(key => <td key={key}>{display(item[key])}</td>)}{resource === 'users' && <td><button className="button button-secondary" onClick={() => changeStatus(item)}>{item.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}</button></td>}</tr>)}</tbody></table></div> : <p>No records found.</p>}
    {state.actionError && <p role="alert">{state.actionError}</p>}
    {pages > 1 && <div className="resource-pagination"><button disabled={page <= 1} onClick={() => setPage(n => n - 1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page >= pages} onClick={() => setPage(n => n + 1)}>Next</button></div>}
  </section>
}

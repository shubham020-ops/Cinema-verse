export function Loader({ full = false, label = 'Loading…' }) {
  return <div className={full ? 'admin-loading full' : 'admin-loading'} role="status">{label}</div>
}

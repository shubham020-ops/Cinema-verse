import { Link } from 'react-router-dom'

export function Button({ children, variant = 'primary', className = '', ...props }) {
  return <button className={`button button-${variant} ${className}`} {...props}>{children}</button>
}

export function ActionLink({ to, children, variant = 'secondary', className = '', ...props }) {
  return <Link className={`button button-${variant} ${className}`} to={to} {...props}>{children}</Link>
}

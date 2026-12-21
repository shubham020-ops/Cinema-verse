import { useEffect } from 'react'
import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom'

function developmentDetails(error) {
  if (error instanceof Error) return { name: error.name, message: error.message, stack: error.stack }
  if (isRouteErrorResponse(error)) return { status: error.status, statusText: error.statusText }
  return { type: 'Unknown route error' }
}

export function RouteErrorBoundary() {
  const error = useRouteError()

  useEffect(() => {
    if (import.meta.env.DEV) console.error('[Cineverse] Route rendering failed', developmentDetails(error))
  }, [error])

  return <section className="state-page route-error" role="alert">
    <span className="eyebrow">Something went wrong</span>
    <h1>We couldn’t open this page.</h1>
    <p>Try another part of Cineverse, or return to the movie collection.</p>
    <div className="hero-actions">
      <Link className="button button-primary" to="/movies">Browse movies</Link>
      <Link className="button button-glass" to="/home">Go to home</Link>
    </div>
  </section>
}

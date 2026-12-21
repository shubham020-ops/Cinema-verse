import { Suspense, lazy, useEffect, useState } from 'react'
import { apiBaseUrl } from '@cineverse/shared/api'
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router-dom'
import { AppProviders } from './AppProviders'
import { MainLayout } from '../components/layout/MainLayout'
import { CinematicIntro } from '../components/intro/CinematicIntro'
import { ScrollToTop } from '../components/common/ScrollToTop'
import { Loader } from '../components/common/Loader'
import { RouteErrorBoundary } from '../components/common/RouteErrorBoundary'
import { useAuth } from '../context/AuthContext'

const PersonDetail = lazy(() => import('../pages/PersonDetail'))
const SeasonDetail = lazy(() => import('../pages/SeasonDetail'))
const Home = lazy(() => import('../pages/Home'))
const Catalog = lazy(() => import('../pages/Catalog'))
const TitleDetail = lazy(() => import('../pages/TitleDetail'))
const Watch = lazy(() => import('../pages/Watch'))
const SearchPage = lazy(() => import('../pages/SearchPage'))
const MyList = lazy(() => import('../pages/MyList'))
const GenresPage = lazy(() => import('../pages/GenresPage'))
const AuthPages = lazy(() => import('../pages/AuthPages'))
const AuthTokenPages = lazy(() => import('../pages/AuthTokenPages'))
const ProfilePage = lazy(() => import('../pages/ProfilePage'))
const InfoPages = lazy(() => import('../pages/InfoPages'))
const NotFound = lazy(() => import('../pages/NotFound'))
const DevelopmentPreview = lazy(() => import('../pages/DevelopmentPreview'))

function AdminRedirect() {
  const destination = import.meta.env.VITE_ADMIN_URL || (import.meta.env.DEV ? 'http://localhost:5174' : '')
  useEffect(() => {
    if (destination) {
      const path = window.location.pathname
      const route = path === '/admin/login' ? '/login' : path === '/admin/movies' || path === '/admin/movies/search' ? '/titles' : '/dashboard'
      window.location.replace(destination.replace(/\/$/, '') + route)
    }
  }, [destination])
  return destination ? <Loader full label="Opening administration…" /> : <main className="section-shell page-top"><h1>Admin is a separate application</h1><p>Set the admin application URL in the frontend configuration.</p></main>
}

function HomeRedirect() {
  return <Navigate to="/home" replace />
}

function GuestRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <Loader full label="Checking your session…" />
  if (user) return <Navigate to={'/home'} replace />
  return children
}

function ProtectedRoute() {
  const { user, loading } = useAuth()
  const [available, setAvailable] = useState(null)
  useEffect(() => {
    if (!import.meta.env.DEV || loading || user) return undefined
    const controller = new window.AbortController()
    const timer = window.setTimeout(() => controller.abort(), 2500)
    fetch(new URL(apiBaseUrl, window.location.origin).origin + '/health/ready', { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setAvailable(response.ok) })
      .catch(() => { setAvailable(false) })
      .finally(() => window.clearTimeout(timer))
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [loading, user])
  if (loading || (import.meta.env.DEV && !user && available === null)) return <Loader full label="Checking your session…" />
  if (!user && import.meta.env.DEV && available === false) return <DevelopmentPreview />
  if (!user) return <Navigate to="/signin" replace />
  return <Outlet />
}

const router = createBrowserRouter([
  { element: <><ScrollToTop /><MainLayout /></>, errorElement: <RouteErrorBoundary />, children: [
    { path: '/signin', element: <GuestRoute><AuthPages mode="login" /></GuestRoute> },
    { path: '/login', element: <Navigate to="/signin" replace /> },
    { path: '/signup', element: <GuestRoute><AuthPages mode="signup" /></GuestRoute> },
    { path: '/forgot-password', element: <GuestRoute><AuthPages mode="forgot" /></GuestRoute> },
    { path: '/reset-password', element: <AuthTokenPages mode="reset" /> },
    { path: '/verify-email', element: <AuthTokenPages mode="verify" /> },
    { path: '/admin/*', element: <AdminRedirect /> },
    { element: <ProtectedRoute />, children: [
      { path: '/', element: <HomeRedirect /> },
      { path: '/home', element: <Home /> },
      { path: '/movie/:id', element: <TitleDetail /> },
      { path: '/catalog/:mediaType/:id', element: <TitleDetail /> },
      { path: '/people/:id', element: <PersonDetail /> },
      { path: '/tv/:id/seasons/:seasonNumber', element: <SeasonDetail /> },
      { path: '/movies', element: <Catalog kind="movies" /> },
      { path: '/movies/:id', element: <TitleDetail /> },
      { path: '/tv-shows', element: <Catalog kind="tv" /> },
      { path: '/series', element: <Catalog kind="series" /> },
      { path: '/watch/:id', element: <Watch /> },
      { path: '/search', element: <SearchPage /> },
      { path: '/my-list', element: <MyList /> },
      { path: '/genres', element: <GenresPage /> },
      { path: '/genre/:slug', element: <GenresPage detail /> },
      { path: '/profile', element: <ProfilePage /> },
      { path: '/notifications', element: <InfoPages page="notifications" /> },
      { path: '/about', element: <InfoPages page="about" /> },
      { path: '/contact', element: <InfoPages page="contact" /> },
      { path: '/help', element: <InfoPages page="help" /> },
      { path: '/faq', element: <InfoPages page="faq" /> },
      { path: '/privacy', element: <InfoPages page="privacy" /> },
      { path: '/terms', element: <InfoPages page="terms" /> },
      { path: '*', element: <NotFound /> },
    ] },
  ] },
])

function SignedInIntro() {
  const { user } = useAuth()
  return user ? <CinematicIntro /> : null
}

export default function App() {
  return <AppProviders><Suspense fallback={<Loader full />}><RouterProvider router={router} /></Suspense><SignedInIntro /></AppProviders>
}



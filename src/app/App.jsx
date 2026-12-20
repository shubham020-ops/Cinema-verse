import { Suspense, lazy } from 'react'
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
const AdminPage = lazy(() => import('../pages/AdminPage'))
const InfoPages = lazy(() => import('../pages/InfoPages'))
const NotFound = lazy(() => import('../pages/NotFound'))

function isAdminUser(user) {
  return user?.isAdmin === true || [user?.role, ...(Array.isArray(user?.roles) ? user.roles : [])]
    .some((role) => ['admin', 'super_admin'].includes(String(role?.name || role || '').toLowerCase()))
}

function HomeRedirect() {
  return <Navigate to="/home" replace />
}

function GuestRoute({ children, adminOnly = false }) {
  const { user, loading } = useAuth()
  if (loading) return <Loader full label="Checking your session…" />
  if (user) return <Navigate to={adminOnly && isAdminUser(user) ? '/admin/dashboard' : '/home'} replace />
  return children
}

function ProtectedRoute({ adminOnly = false }) {
  const { user, loading } = useAuth()
  if (loading) return <Loader full label="Checking your session…" />
  if (!user) return <Navigate to="/signin" replace />
  if (adminOnly && !isAdminUser(user)) return <Navigate to="/home" replace />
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
    { path: '/admin/login', element: <GuestRoute adminOnly><AuthPages mode="admin-login" /></GuestRoute> },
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
    { element: <ProtectedRoute adminOnly />, children: [
      { path: '/admin', element: <Navigate to="/admin/dashboard" replace /> },
      { path: '/admin/dashboard', element: <AdminPage /> },
      { path: '/admin/movies', element: <AdminPage /> },
      { path: '/admin/movies/search', element: <AdminPage /> },
      { path: '/admin/settings', element: <AdminPage /> },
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



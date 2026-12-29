import { useEffect, useState } from 'react'
import { Route, Routes } from 'react-router'
import { request, type ApiError } from './api'
import ErrorMessage from './components/ErrorMessage'
import Navbar from './components/Navbar'
import type { User } from './components/UserMenu'
import LoginPage from './pages/LoginPage'
import PullPage from './pages/PullPage'
import PullsPage from './pages/PullsPage'
import ReposPage from './pages/ReposPage'

function startsDark() {
  const saved = localStorage.getItem('theme')
  if (saved) return saved === 'dark'
  // Follow the system until the user chooses
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function App() {
  const [dark, setDark] = useState(startsDark)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ApiError | null>(null)
  const [logOutError, setLogOutError] = useState<ApiError | null>(null)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  useEffect(() => {
    loadUser()
  }, [])

  function changeTheme() {
    setDark(!dark)
    localStorage.setItem('theme', dark ? 'light' : 'dark')
  }

  async function loadUser() {
    try {
      setUser(await request<User>('/auth/me'))
      setError(null)
    } catch (error) {
      // 401 only means the user is logged out
      if ((error as ApiError).status !== 401) setError(error as ApiError)
    }
    setLoading(false)
  }

  async function logOut() {
    setLogOutError(null)
    try {
      await request('/auth/logout', { method: 'POST' })
      setUser(null)
    } catch (error) {
      // 401 means the session had already ended
      if ((error as ApiError).status === 401) setUser(null)
      else setLogOutError(error as ApiError)
    }
  }

  function page() {
    if (loading) return <p className="p-2">Loading...</p>
    if (error) {
      return (
        <div className="p-2">
          <ErrorMessage error={error} onRetry={loadUser} />
        </div>
      )
    }
    if (!user) return <LoginPage />
    return (
      <Routes>
        <Route path="/" element={<ReposPage />} />
        <Route path="/repos/:owner/:name" element={<PullsPage />} />
        <Route path="/repos/:owner/:name/pulls/:number" element={<PullPage />} />
        <Route
          path="/repos/:owner/:name/pulls/:number/analyses/:analysisId"
          element={<PullPage />}
        />
        <Route path="*" element={<p className="p-2">Page not found.</p>} />
      </Routes>
    )
  }

  return (
    // As tall as the window. The parts of each page scroll instead of the page
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <Navbar user={user} dark={dark} onChangeTheme={changeTheme} onLogOut={logOut} />
      {logOutError && (
        <div className="panel mx-4 mb-4 shrink-0 px-5 py-1">
          <ErrorMessage error={logOutError} onRetry={logOut} />
        </div>
      )}
      {/* The space around the panels, which is also the space between them */}
      <main className="min-h-0 flex-1 px-4 pb-4">{page()}</main>
    </div>
  )
}

export default App

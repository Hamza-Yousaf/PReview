import { useEffect, useState } from 'react'
import { Link, Route, Routes } from 'react-router'
import { request, type ApiError } from './api'
import ErrorMessage from './components/ErrorMessage'
import LoginPage from './pages/LoginPage'
import PullPage from './pages/PullPage'
import PullsPage from './pages/PullsPage'
import ReposPage from './pages/ReposPage'
import UserMenu, { type User } from './components/UserMenu'

function App() {
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<ApiError | null>(null)
  const [logOutError, setLogOutError] = useState<ApiError | null>(null)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])

  useEffect(() => {
    loadUser()
  }, [])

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
    if (loading) return <p>Loading...</p>
    if (error) return <ErrorMessage error={error} onRetry={loadUser} />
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
        <Route path="*" element={<p>Page not found.</p>} />
      </Routes>
    )
  }

  return (
    <div className="min-h-screen bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">
      <header className="flex items-center justify-between border-b border-gray-200 px-6 py-4 dark:border-gray-700">
        <Link to="/" className="text-lg font-semibold">
          PReview
        </Link>
        <div className="flex items-center gap-4">
          {user && <UserMenu user={user} onLogOut={logOut} />}
          <button
            type="button"
            onClick={() => setDark(!dark)}
            className="cursor-pointer rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
          >
            {dark ? 'Light mode' : 'Dark mode'}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-4xl p-6">
        {logOutError && <ErrorMessage error={logOutError} onRetry={logOut} />}
        {page()}
      </main>
    </div>
  )
}

export default App

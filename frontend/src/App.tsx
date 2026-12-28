import { useEffect, useState } from 'react'
import { Link, Route, Routes } from 'react-router'
import LoginPage from './LoginPage'
import PullPage from './PullPage'
import PullsPage from './PullsPage'
import ReposPage from './ReposPage'
import UserMenu, { type User } from './UserMenu'

function App() {
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [apiDown, setApiDown] = useState(false)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])

  useEffect(() => {
    // The session cookie is only sent to the API with this option
    fetch('http://localhost:8000/auth/me', { credentials: 'include' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setUser(data))
      .catch(() => setApiDown(true))
      .finally(() => setLoading(false))
  }, [])

  function logOut() {
    fetch('http://localhost:8000/auth/logout', {
      method: 'POST',
      credentials: 'include',
    })
      .then((response) => {
        // 401 means the session had already ended
        if (response.ok || response.status === 401) setUser(null)
      })
      .catch(() => setApiDown(true))
  }

  function page() {
    if (loading) return <p>Loading...</p>
    if (apiDown) return <p>Could not reach the API. Check that it is running.</p>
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
        {page()}
      </main>
    </div>
  )
}

export default App

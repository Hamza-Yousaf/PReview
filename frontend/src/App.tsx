import { useEffect, useState } from 'react'
import Login from './Login'
import StatusPage from './StatusPage'

function App() {
  const [dark, setDark] = useState(localStorage.getItem('theme') === 'dark')

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])

  return (
    <div className="min-h-screen bg-white text-gray-900 dark:bg-gray-900 dark:text-gray-100">
      <header className="flex items-center justify-between border-b border-gray-200 px-6 py-4 dark:border-gray-700">
        <span className="text-lg font-semibold">PReview</span>
        <div className="flex items-center gap-4">
          <Login />
          <button
            type="button"
            onClick={() => setDark(!dark)}
            className="cursor-pointer rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
          >
            {dark ? 'Light mode' : 'Dark mode'}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-2xl p-6">
        <StatusPage />
      </main>
    </div>
  )
}

export default App

import { useEffect, useState } from 'react'

type Health = {
  api: string
  database: string
}

function StatusPage() {
  const [health, setHealth] = useState<Health | null>(null)

  useEffect(() => {
    fetch('http://localhost:8000/health')
      .then((response) => response.json())
      .then((data) => setHealth(data))
      .catch(() => setHealth({ api: 'error', database: 'unknown' }))
  }, [])

  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Status</h1>
      {health ? (
        <ul className="divide-y divide-gray-200 rounded border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
          <StatusRow name="API" status={health.api} />
          <StatusRow name="Database" status={health.database} />
        </ul>
      ) : (
        <p>Loading...</p>
      )}
    </>
  )
}

function StatusRow({ name, status }: { name: string; status: string }) {
  const color =
    status === 'ok'
      ? 'text-green-700 dark:text-green-400'
      : 'text-red-700 dark:text-red-400'

  return (
    <li className="flex justify-between px-4 py-3">
      <span>{name}</span>
      <span className={color}>{status}</span>
    </li>
  )
}

export default StatusPage

import { useEffect, useState } from 'react'

export const API_URL = 'http://localhost:8000'

export type ApiError = {
  message: string
  // Whether trying again can help
  retry: boolean
  // Null when there was no answer
  status: number | null
}

// Sends a request and returns the answer. Every failure is thrown as an ApiError
export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    // The session cookie is only sent to the API with this option
    response = await fetch(API_URL + path, { ...options, credentials: 'include' })
  } catch {
    const message = 'Could not reach the API. Check that it is running.'
    throw { message, retry: true, status: null } satisfies ApiError
  }

  // Null if there is no answer to read, or if it isn't JSON
  const text = await response.text().catch(() => '')
  const data = parse(text)
  if (response.ok && (data !== undefined || response.status === 204)) return data

  throw {
    message: data?.detail ?? 'The API sent an unexpected answer. Check its logs.',
    retry: data?.retry ?? true,
    status: response.status,
  } satisfies ApiError
}

function parse(text: string) {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// Loads data when the component appears and when the path changes
export function useApi<T>(path: string) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  // The path that the data or the error is for
  const [loadedPath, setLoadedPath] = useState<string | null>(null)
  // Changing this loads the data again
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // Set when the path changes before the answer arrives
    let outdated = false

    async function load() {
      try {
        const answer = await request<T>(path)
        if (outdated) return
        setData(answer)
        setError(null)
      } catch (error) {
        if (outdated) return
        setError(error as ApiError)
      }
      setLoadedPath(path)
    }
    load()

    return () => {
      outdated = true
    }
  }, [path, attempt])

  function retry() {
    setError(null)
    setLoadedPath(null)
    setAttempt(attempt + 1)
  }

  const loading = loadedPath !== path
  // The data of the previous path stays until the new data arrives
  return { data, error: loading ? null : error, loading, retry }
}

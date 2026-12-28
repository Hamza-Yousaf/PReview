import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

type PullCounts = {
  pull_number: number
  // Its latest complete analysis
  analysis_id: number
  // Null for analyses from before this was saved
  created_at: string | null
  severities: { Critical: number; High: number; Medium: number; Low: number }
}

// Most serious first. The colors are in index.css
const severities = [
  { name: 'Critical', color: 'var(--critical)' },
  { name: 'High', color: 'var(--high)' },
  { name: 'Medium', color: 'var(--medium)' },
  { name: 'Low', color: 'var(--low)' },
] as const

// Shows how many findings each analyzed pull request of a repository introduced
function TrendChart() {
  const { owner, name } = useParams()
  // Oldest first
  const [pulls, setPulls] = useState<PullCounts[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadTrend() {
      try {
        const response = await fetch(
          `http://localhost:8000/repos/${owner}/${name}/trend`,
          { credentials: 'include' },
        )
        const data = await response.json()
        if (response.ok) {
          setPulls(data)
        } else {
          setError(data.detail)
        }
      } catch {
        setError('Could not load the trend chart. Please try again.')
      }
    }
    loadTrend()
  }, [owner, name])

  if (error) return <p role="alert">{error}</p>
  if (pulls.length === 0) return null

  return (
    <section className="mb-6 rounded border border-gray-200 px-4 py-3 text-sm dark:border-gray-700">
      <h2 className="mb-3 text-base font-semibold">
        Introduced findings per pull request
      </h2>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={pulls}>
          <CartesianGrid vertical={false} strokeOpacity={0.3} />
          <XAxis
            dataKey={(pull: PullCounts) => `#${pull.pull_number}`}
            tick={{ fill: 'currentColor' }}
          />
          <YAxis allowDecimals={false} width={40} tick={{ fill: 'currentColor' }} />
          <Tooltip
            cursor={{ fillOpacity: 0.2 }}
            contentStyle={{ background: 'var(--tooltip)' }}
            itemStyle={{ color: 'inherit' }}
            // The default order is alphabetical
            itemSorter={(item) => severities.findIndex(({ name }) => name === item.name)}
          />
          <Legend
            itemSorter={null}
            // The default text color is the bar's
            formatter={(name) => (
              <span className="text-gray-900 dark:text-gray-100">{name}</span>
            )}
          />
          {severities.map(({ name, color }) => (
            // The same stackId puts them on top of each other
            <Bar
              key={name}
              name={name}
              dataKey={`severities.${name}`}
              stackId="severities"
              fill={color}
              maxBarSize={24}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
      <details className="mt-2">
        <summary className="cursor-pointer">Show as a table</summary>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-left">
            <thead>
              <tr>
                <th>Pull request</th>
                <th>Analyzed</th>
                {severities.map(({ name }) => (
                  <th key={name}>{name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pulls.map((pull) => (
                <tr key={pull.pull_number}>
                  <td>
                    <Link
                      to={`pulls/${pull.pull_number}/analyses/${pull.analysis_id}`}
                      className="underline"
                    >
                      #{pull.pull_number}
                    </Link>
                  </td>
                  <td>
                    {pull.created_at
                      ? new Date(pull.created_at).toLocaleDateString()
                      : 'Unknown date'}
                  </td>
                  {severities.map(({ name }) => (
                    <td key={name}>{pull.severities[name]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

export default TrendChart

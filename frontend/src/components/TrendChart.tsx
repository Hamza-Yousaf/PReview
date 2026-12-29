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
import { useApi } from '../api'
import { severities } from '../severities'
import ErrorMessage from './ErrorMessage'
import Icon from './Icon'
import Panel from './Panel'

type PullCounts = {
  pull_number: number
  // Its latest complete analysis
  analysis_id: number
  // Null for analyses from before this was saved
  created_at: string | null
  severities: { Critical: number; High: number; Medium: number; Low: number }
}

// Shows how many findings each analyzed pull request of a repository introduced
function TrendChart() {
  const { owner, name } = useParams()
  // Sorted by number
  const { data: pulls, error, retry } = useApi<PullCounts[]>(
    `/repos/${owner}/${name}/trend`,
  )

  if (error) {
    return (
      <div className="panel shrink-0 px-5 py-3 xl:w-[32rem] xl:self-start">
        <ErrorMessage error={error} onRetry={retry} />
      </div>
    )
  }
  if (!pulls?.length) return null

  return (
    <Panel
      title="Introduced findings per pull request"
      icon="chart"
      className="order-last flex shrink-0 xl:order-none xl:max-h-full xl:w-[32rem] xl:self-start"
    >
      <div className="min-h-0 overflow-y-auto px-5 pb-5 text-sm">
        <ResponsiveContainer width="100%" height={340}>
          <BarChart data={pulls} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis
              dataKey={(pull: PullCounts) => `#${pull.pull_number}`}
              tick={{ fill: 'var(--color-muted)', fontSize: 12 }}
              tickMargin={8}
              tickLine={false}
              axisLine={{ stroke: 'var(--color-control)' }}
            />
            <YAxis
              allowDecimals={false}
              width={28}
              tick={{ fill: 'var(--color-muted)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-soft)', stroke: 'none' }}
            separator=": "
              contentStyle={{
                background: 'var(--color-panel)',
                border: '1px solid var(--color-control)',
                borderRadius: 12,
                padding: '10px 14px',
              }}
              labelStyle={{ fontWeight: 600 }}
              itemStyle={{ color: 'inherit', padding: 0 }}
              // The default order is alphabetical
              itemSorter={(item) => severities.findIndex(({ name }) => name === item.name)}
            />
            <Legend
              itemSorter={null}
              iconType="circle"
              iconSize={8}
              wrapperStyle={{ paddingTop: 16 }}
              // The default text color is the bar's
              formatter={(name) => <span className="mr-2 text-ink">{name}</span>}
            />
            {severities.map(({ name, color }) => (
              // The same stackId puts them on top of each other
              <Bar
                key={name}
                name={name}
                dataKey={`severities.${name}`}
                stackId="severities"
                fill={color}
                // Looks like a small gap between the severities
                stroke="var(--color-panel)"
                strokeWidth={2}
                radius={5}
                maxBarSize={28}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
        <details className="group/table mt-5">
          <summary className="flex w-fit cursor-pointer items-center gap-1.5 font-medium text-muted transition-colors hover:text-accent">
            <Icon name="chevron" className="size-4 transition-transform group-open/table:rotate-90" />
            Show as a table
          </summary>
          <div className="overflow-x-auto">
            <table className="mt-3 w-full text-left tabular-nums [&_td]:border-t [&_td]:border-line [&_td]:py-2 [&_td]:pr-3 [&_th]:py-2 [&_th]:font-medium [&_th]:text-muted [&_th]:pr-3">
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
                        className="link"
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
      </div>
    </Panel>
  )
}

export default TrendChart

import { useSearchParams } from 'react-router'

type Option = { value: string; label: string }

const severities = ['Critical', 'High', 'Medium', 'Low']
const categories = ['Security', 'Bug', 'Complexity', 'Dependency']
const groups = [
  { value: 'true', label: 'Introduced' },
  { value: 'false', label: 'Existing' },
]

function toOptions(values: string[]): Option[] {
  return values.map((value) => ({ value, label: value }))
}

// The filters are kept in the URL, so refreshing or going back doesn't lose them
function Filters({ files, active }: { files: string[]; active: boolean }) {
  const [, setSearchParams] = useSearchParams()

  return (
    <div className="flex shrink-0 flex-wrap items-end gap-3 px-5 pb-4 text-sm">
      <Filter name="severity" label="Severity" options={toOptions(severities)} />
      <Filter name="category" label="Category" options={toOptions(categories)} />
      <Filter name="file" label="File" options={toOptions(files)} />
      <Filter name="introduced" label="Group" options={groups} />
      {active && (
        <button
          type="button"
          onClick={() => setSearchParams({})}
          className="small-button"
        >
          Clear filters
        </button>
      )}
    </div>
  )
}

function Filter(props: { name: string; label: string; options: Option[] }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const value = searchParams.get(props.name) ?? ''
  // A file from the URL may have no findings in this analysis
  const missing = value && !props.options.some((option) => option.value === value)

  function change(newValue: string) {
    const params = new URLSearchParams(searchParams)
    if (newValue) {
      params.set(props.name, newValue)
    } else {
      params.delete(props.name)
    }
    setSearchParams(params)
  }

  return (
    <label className="flex min-w-28 flex-1 flex-col gap-1.5 text-xs font-medium text-muted">
      {props.label}
      <select
        value={value}
        onChange={(event) => change(event.target.value)}
        className="w-full cursor-pointer rounded-lg border border-control bg-panel px-2 py-1.5 text-sm font-normal text-ink transition-colors hover:border-accent"
      >
        <option value="">All</option>
        {props.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
        {missing && <option value={value}>{value}</option>}
      </select>
    </label>
  )
}

export default Filters

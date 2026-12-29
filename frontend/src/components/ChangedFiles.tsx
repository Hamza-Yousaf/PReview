import { useState } from 'react'
import { useParams } from 'react-router'
import { useApi } from '../api'
import ErrorMessage from './ErrorMessage'
import Icon from './Icon'

type Line = {
  type: 'header' | 'added' | 'deleted' | 'unchanged' | 'note'
  old: number | null
  new: number | null
  text: string
}

type ChangedFile = {
  name: string
  old_name: string | null
  status: string
  additions: number
  deletions: number
  // Missing when GitHub gives no diff
  lines: Line[] | null
}

const lineColors = {
  header: 'bg-accent/8 text-muted',
  added: 'bg-good/12',
  deleted: 'bg-bad/12',
  unchanged: '',
  note: 'text-muted',
}

const signs = { header: '', added: '+', deleted: '-', unchanged: '', note: '' }

function ChangedFiles() {
  const { owner, name, number } = useParams()
  const { data, error, retry } = useApi<{ files: ChangedFile[] }>(
    `/repos/${owner}/${name}/pulls/${number}/files`,
  )

  if (error) {
    return (
      <div className="px-5 pb-4">
        <ErrorMessage error={error} onRetry={retry} />
      </div>
    )
  }
  if (!data) return <p className="px-5 pb-5 text-sm text-muted">Loading files...</p>
  if (data.files.length === 0) return <p className="px-5 pb-5 text-sm text-muted">No files changed.</p>

  return (
    <ul className="divide-y divide-line border-t border-line">
      {data.files.map((file) => (
        <FileItem key={file.name} file={file} />
      ))}
    </ul>
  )
}

function FileItem({ file }: { file: ChangedFile }) {
  const [open, setOpen] = useState(false)

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-start gap-3 px-5 py-3.5 text-left font-mono text-xs -outline-offset-2 transition-colors hover:bg-soft aria-expanded:bg-soft"
      >
        <Icon
          name="chevron"
          className={`size-4 text-muted transition-transform ${open ? 'rotate-90' : ''}`}
        />
        <span className="min-w-0 flex-1 break-words">
          {file.old_name && `${file.old_name} → `}
          {file.name}
        </span>
        <span className="flex shrink-0 gap-2">
          <span className="text-muted capitalize">{file.status}</span>
          <span className="text-good">+{file.additions}</span>
          <span className="text-bad">-{file.deletions}</span>
        </span>
      </button>
      {/* Only open files are rendered, so a large pull request stays fast */}
      {open && <Diff file={file} />}
    </li>
  )
}

function Diff({ file }: { file: ChangedFile }) {
  if (!file.lines) {
    return (
      <p className="border-t border-line px-5 py-4 text-sm text-muted">
        {file.additions + file.deletions > 0
          ? 'GitHub left out this diff, usually because it is too large.'
          : 'No text changes to show. The file may be binary, empty or only renamed.'}
      </p>
    )
  }

  return (
    <div className="overflow-x-auto border-t border-line py-2">
      <table className="w-full font-mono text-xs leading-5">
        <tbody>
          {file.lines.map((line, index) => (
            <tr key={index} className={lineColors[line.type]}>
              <td className="px-2 text-right text-muted select-none">{line.old}</td>
              <td className="px-2 text-right text-muted select-none">{line.new}</td>
              <td className="px-1 select-none">{signs[line.type]}</td>
              <td className="w-full pr-4 whitespace-pre">{line.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default ChangedFiles

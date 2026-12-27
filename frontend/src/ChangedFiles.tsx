import { useEffect, useState } from 'react'
import { useParams } from 'react-router'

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
  header: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
  added: 'bg-green-100 dark:bg-green-950',
  deleted: 'bg-red-100 dark:bg-red-950',
  unchanged: '',
  note: 'text-gray-600 dark:text-gray-400',
}

const signs = { header: '', added: '+', deleted: '-', unchanged: '', note: '' }

function ChangedFiles() {
  const { owner, name, number } = useParams()
  const [files, setFiles] = useState<ChangedFile[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    async function loadFiles() {
      try {
        const response = await fetch(
          `http://localhost:8000/repos/${owner}/${name}/pulls/${number}/files`,
          { credentials: 'include' },
        )
        const data = await response.json()
        if (response.ok) {
          setFiles(data.files)
        } else {
          setError(data.detail)
        }
      } catch {
        setError('Could not load the changed files. Please try again.')
      }
    }
    loadFiles()
  }, [owner, name, number])

  if (error) return <p role="alert">{error}</p>
  if (!files) return <p>Loading files...</p>
  if (files.length === 0) return <p>No files changed.</p>

  return (
    <ul className="divide-y divide-gray-200 rounded border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
      {files.map((file) => (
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
        className="flex w-full cursor-pointer justify-between gap-4 px-4 py-3 text-left hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        <span className="min-w-0 break-words">
          {file.old_name && `${file.old_name} → `}
          {file.name}
        </span>
        <span className="flex gap-2 text-sm">
          <span className="capitalize">{file.status}</span>
          <span className="text-green-700 dark:text-green-400">+{file.additions}</span>
          <span className="text-red-700 dark:text-red-400">-{file.deletions}</span>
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
      <p className="px-4 pb-3 text-sm">
        {file.additions + file.deletions > 0
          ? 'GitHub left out this diff, usually because it is too large.'
          : 'No text changes to show. The file may be binary, empty or only renamed.'}
      </p>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full font-mono text-xs">
        <tbody>
          {file.lines.map((line, index) => (
            <tr key={index} className={lineColors[line.type]}>
              <td className="px-2 text-right text-gray-500 select-none">{line.old}</td>
              <td className="px-2 text-right text-gray-500 select-none">{line.new}</td>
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

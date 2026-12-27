export type Status = 'open' | 'merged' | 'closed'

const colors = {
  open: 'text-green-700 dark:text-green-400',
  merged: 'text-purple-700 dark:text-purple-400',
  closed: 'text-red-700 dark:text-red-400',
}

function PullStatus({ status }: { status: Status }) {
  return <span className={`text-sm capitalize ${colors[status]}`}>{status}</span>
}

export default PullStatus

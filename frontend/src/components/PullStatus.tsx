export type Status = 'open' | 'merged' | 'closed'

const colors = {
  open: 'bg-good/12 text-good',
  merged: 'bg-critical/12 text-ink',
  closed: 'bg-bad/12 text-bad',
}

function PullStatus({ status }: { status: Status }) {
  return (
    <span
      className={`inline-block rounded-md px-2 py-0.5 text-xs font-semibold capitalize ${colors[status]}`}
    >
      {status}
    </span>
  )
}

export default PullStatus

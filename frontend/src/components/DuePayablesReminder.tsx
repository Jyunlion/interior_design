import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { Payable } from '../api/types.ts'
import { duePayablesReminder } from '../lib/expenses.ts'

function DuePayablesReminder() {
  const [due, setDue] = useState<Payable[]>([])

  useEffect(() => {
    api
      .listDuePayables()
      .then((list) => setDue(Array.isArray(list) ? list : []))
      .catch(() => setDue([]))
  }, [])

  if (due.length === 0) {
    return null
  }
  return (
    <div className="notice notice--warning notice--action" role="status">
      <span>{duePayablesReminder(due)}</span>
      <Link className="button button--secondary button--small" to="/money#payables">
        去付款
      </Link>
    </div>
  )
}

export default DuePayablesReminder

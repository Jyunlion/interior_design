import type { ReactNode } from 'react'
import '../../styles/notice-stack.css'

type Props = { children: ReactNode }

function NoticeStack({ children }: Props) {
  return <div className="notice-stack">{children}</div>
}

export default NoticeStack

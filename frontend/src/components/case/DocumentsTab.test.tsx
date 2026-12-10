import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseDocument } from '../../api/types.ts'
import DocumentsTab from './DocumentsTab.tsx'

const caseData = { id: 7, name: '陳宅' } as Case

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function doc(id: number, version: number, note = ''): CaseDocument {
  return {
    id,
    caseId: 7,
    groupId: 1,
    title: '水電配置圖',
    category: 'drawing',
    version,
    contentType: 'application/pdf',
    size: 150000,
    note,
    clientVisible: true,
    createdAt: `2026-12-0${version}T02:00:00Z`,
    latest: false,
  }
}

describe('DocumentsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the latest version and uploads a new one into the same group', async () => {
    let documents = [doc(1, 1)]
    const uploads: FormData[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST' && String(input).endsWith('/documents')) {
          const form = init.body as FormData
          uploads.push(form)
          const created = doc(2, 2, String(form.get('note')))
          documents = [...documents, created]
          return Promise.resolve(jsonResponse(created, 201))
        }
        return Promise.resolve(jsonResponse(documents))
      }),
    )
    render(<DocumentsTab caseData={caseData} />)

    expect(await screen.findByText('第 1 版')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '上傳新版本' }))
    expect(screen.queryByLabelText('名稱')).not.toBeInTheDocument()
    const file = new File(['%PDF-1.4'], 'v2.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('檔案（PDF 或照片，20 MB 以內）'), { target: { files: [file] } })
    fireEvent.change(screen.getByLabelText('這版改了什麼'), { target: { value: '廚房插座移到右側' } })
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))

    expect(await screen.findByText('第 2 版')).toBeInTheDocument()
    expect(uploads[0].get('groupId')).toBe('1')
    expect(uploads[0].get('title')).toBe('水電配置圖')
    expect(screen.getByText('舊版本（1）與刪除')).toBeInTheDocument()
  })

  it('names a new upload after the picked file', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse([]))))
    render(<DocumentsTab caseData={caseData} />)

    fireEvent.click(await screen.findByRole('button', { name: '上傳圖面或合約' }))
    const file = new File(['x'], '平面配置圖.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('檔案（PDF 或照片，20 MB 以內）'), { target: { files: [file] } })
    await waitFor(() => expect(screen.getByLabelText('名稱')).toHaveValue('平面配置圖'))
    expect(screen.getByLabelText('業主可在進度連結看到')).toBeChecked()
  })
})

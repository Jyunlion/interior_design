import { useEffect, useRef, useState } from 'react'
import { plansApi } from '../../api/plans.ts'
import type { DrawingPlan } from '../../api/types.ts'
import type { PdfFile } from '../../lib/pdfPage.ts'
import { shrinkPhoto } from '../../lib/photoResize.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import { documentFileUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { plan: DrawingPlan; onReady: (plan: DrawingPlan) => void; onCancel?: () => void }

const mostPreviews = 60

function PlanImageSetup({ plan, onReady, onCancel }: Props) {
  const [file, setFile] = useState<PdfFile | null>(null)
  const [saving, setSaving] = useState(0)
  const [failure, setFailure] = useState('')
  const { documentId, contentType } = plan

  async function store(image: Blob, page: number, pages?: number) {
    try {
      onReady(await plansApi.saveImage(documentId, image, page, { pages }))
    } catch (problem) {
      setFailure(errorMessage(problem))
      setSaving(0)
    }
  }

  async function takePage(pdf: PdfFile, page: number) {
    setSaving(page)
    setFailure('')
    try {
      const { pageImage } = await import('../../lib/pdfPage.ts')
      await store(await pageImage(pdf, page), page, pdf.numPages)
    } catch {
      setFailure('這一頁轉不出圖片，請改用截圖。')
      setSaving(0)
    }
  }

  const opened = useLatestCallback((pdf: PdfFile) => {
    setFile(pdf)
    if (pdf.numPages === 1 && !onCancel) {
      void takePage(pdf, 1)
    }
  })

  useEffect(() => {
    if (contentType !== 'application/pdf') {
      return
    }
    let active = true
    let pdf: PdfFile | undefined
    import('../../lib/pdfPage.ts')
      .then(({ openPdf }) => openPdf(documentFileUrl(documentId)))
      .then((result) => {
        pdf = result
        if (active) {
          opened(result)
        } else {
          void result.loadingTask.destroy()
        }
      })
      .catch(() => active && setFailure('這份 PDF 打不開，請改用截圖。'))
    return () => {
      active = false
      void pdf?.loadingTask.destroy()
    }
  }, [documentId, contentType, opened])

  return (
    <div className="plan-setup">
      {!failure && (!file || saving > 0) && (
        <p className="muted" role="status">
          {saving > 0 ? '正在把這一頁轉成圖片…' : 'PDF 開啟中…'}
        </p>
      )}
      {failure && (
        <p className="error-text" role="alert">
          {failure}
        </p>
      )}
      {file && saving === 0 && (
        <>
          <h2>要標哪一頁？</h2>
          <ul className="plan-pages">
            {Array.from({ length: Math.min(file.numPages, mostPreviews) }, (_, index) => index + 1).map((page) => (
              <li key={page}>
                <PageChoice file={file} page={page} current={page === plan.page} onPick={() => void takePage(file, page)} />
              </li>
            ))}
          </ul>
        </>
      )}
      {saving === 0 && (
        <div className="button-row">
          <label className="button button--secondary button--small plan-setup__file">
            改用截圖或照片
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="visually-hidden"
              onChange={(event) => {
                const picked = event.target.files?.[0]
                if (picked) {
                  setSaving(1)
                  setFailure('')
                  void shrinkPhoto(picked).then((image) => store(image, plan.page || 1))
                }
              }}
            />
          </label>
          {onCancel && (
            <button type="button" className="button button--secondary button--small" onClick={onCancel}>
              取消
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function PageChoice({ file, page, current, onPick }: { file: PdfFile; page: number; current: boolean; onPick: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  const [preview, setPreview] = useState('')

  useEffect(() => {
    let active = true
    let url = ''
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) {
        return
      }
      observer.disconnect()
      import('../../lib/pdfPage.ts')
        .then(({ pagePreview }) => pagePreview(file, page))
        .then((image) => {
          if (active) {
            url = URL.createObjectURL(image)
            setPreview(url)
          }
        })
        .catch(() => undefined)
    })
    if (button.current) {
      observer.observe(button.current)
    }
    return () => {
      active = false
      observer.disconnect()
      URL.revokeObjectURL(url)
    }
  }, [file, page])

  return (
    <button ref={button} type="button" className="plan-page" aria-current={current || undefined} onClick={onPick}>
      <span className="plan-page__image">{preview && <img src={preview} alt="" />}</span>第 {page} 頁{current && '（上次）'}
    </button>
  )
}

export default PlanImageSetup

type Props = { page: number; pages: number; onPage: (page: number) => void }

function SheetPages({ page, pages, onPage }: Props) {
  if (pages === 1) {
    return null
  }
  if (pages === 0) {
    return (
      <button type="button" className="button button--quiet button--small sheet-pages__more" onClick={() => onPage(page + 1)}>
        看 PDF 其他頁
      </button>
    )
  }
  return (
    <div className="sheet-pages" role="group" aria-label="PDF 的頁">
      <button type="button" className="button button--secondary button--small" aria-label="上一頁" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ‹
      </button>
      <span role="status">
        第 {page}／{pages} 頁
      </span>
      <button type="button" className="button button--secondary button--small" aria-label="下一頁" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        ›
      </button>
    </div>
  )
}

export default SheetPages

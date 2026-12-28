import { type ReactNode, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { boardImage, boardLayoutFor, canShareImages, drawBoard, letGo, type Picture, saveImage, shareImage } from '../../lib/boardDrawing.ts'
import type { BoardFormat, BoardStudio } from '../../lib/boardLayout.ts'
import {
  boardContent,
  type BoardChoices,
  boardFileName,
  boardFormats,
  type BoardSource,
  boardStyles,
  canMove,
  isFull,
  keepChoices,
  leaveOut,
  longestTitle,
  moved,
  pieceWords,
  putBack,
  savedChoices,
  shownBoard,
} from '../../lib/materialBoard.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { usePictures } from '../../lib/usePictures.ts'
import ActionBar from '../ActionBar.tsx'
import BoardPieces from './BoardPieces.tsx'
import BoardPreview from './BoardPreview.tsx'
import { thumbUrl } from '../../api/fileUrls.ts'

export type BoardOwner = BoardStudio & { logoUrl?: string }

type Props = { source: BoardSource; owner: BoardOwner; children?: ReactNode }

type SwitchProps<T extends string> = { label: string; options: { value: T; name: string }[]; value: T; onPick: (value: T) => void }

function Switch<T extends string>({ label, options, value, onPick }: SwitchProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" className={`segmented__option${option.value === value ? ' segmented__option--active' : ''}`} aria-pressed={option.value === value} onClick={() => onPick(option.value)}>
          {option.name}
        </button>
      ))}
    </div>
  )
}

const styleOptions = boardStyles.map(({ style, name }) => ({ value: style, name }))
const formatOptions = boardFormats.map(({ format, name }) => ({ value: format, name }))

type Printing = { url: string; format: BoardFormat }

function PrintSheet({ url, format }: Printing) {
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return <img className={`board-print board-print--${format}`} src={url} alt="" onLoad={() => window.print()} />
}

function BoardEditor({ source, owner, children }: Props) {
  const [choices, setChoices] = useState(() => savedChoices(source))
  const [selected, setSelected] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [printing, setPrinting] = useState<Printing | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const image = useRef<Blob | null>(null)
  const listId = useId()
  const canShare = useMemo(() => canShareImages(), [])

  const drawnChoices = useDeferredValue(choices)

  const shown = useMemo(() => shownBoard(source, choices), [source, choices])
  const { lead, pieces, colors } = shown
  const layout = useMemo(
    () => boardLayoutFor(drawnChoices.format, drawnChoices.style, boardContent(shownBoard(source, drawnChoices), drawnChoices, owner.name || owner.logo ? owner : null)),
    [source, drawnChoices, owner],
  )

  const all = [...(lead ? [lead] : []), ...pieces]
  const logoUrl = choices.studio ? (owner.logoUrl ?? '') : ''
  const previews = usePictures(all.map(({ url }) => thumbUrl(url)))
  const pictures = usePictures(previews.waiting > 0 ? [] : [...all.map(({ url }) => screenUrl(url)), ...(lead ? [lead.url] : []), ...(logoUrl ? [logoUrl] : [])])
  const missing = all.filter(({ url }) => pictures.failed.includes(screenUrl(url)))
  const lost = missing.length > 0 || (logoUrl !== '' && pictures.failed.includes(logoUrl))
  const ready = previews.waiting + pictures.waiting === 0 && !lost && drawnChoices === choices

  useLayoutEffect(() => {
    const pen = canvas.current?.getContext('2d')
    if (pen) {
      const drawn = new Map(
        source.pieces.flatMap(({ key, url }): [string, Picture][] => {
          const picture = pictures.ready.get(url) ?? pictures.ready.get(screenUrl(url)) ?? previews.ready.get(thumbUrl(url))
          return picture ? [[key, picture]] : []
        }),
      )
      drawBoard(pen, layout, drawn, pictures.ready.get(logoUrl) ?? null)
    }
    image.current = null
  }, [source, layout, pictures.ready, previews.ready, logoUrl])

  useEffect(() => {
    const drawn = canvas.current
    return () => {
      if (drawn) {
        letGo(drawn)
      }
    }
  }, [])

  function change(next: BoardChoices) {
    setChoices(next)
    setNotice('')
    keepChoices(source.scope, next)
  }

  async function makeImage(): Promise<Blob | null> {
    if (image.current) {
      return image.current
    }
    try {
      image.current = canvas.current && (await boardImage(canvas.current))
    } catch {
      setNotice('圖片沒做出來，關掉其他分頁再試一次')
    }
    return image.current
  }

  async function withImage(handle: (made: Blob) => Promise<void> | void) {
    setSelected('')
    setNotice('')
    setBusy(true)
    const made = await makeImage()
    if (made) {
      await handle(made)
    }
    setBusy(false)
  }

  const name = boardFileName(choices.title)

  const save = (made: Blob) => {
    saveImage(made, name)
    setNotice(`已下載「${name}」`)
  }

  const share = async (made: Blob) => {
    const outcome = await shareImage(made, name)
    if (outcome === 'tap-again') {
      setNotice('圖片好了，再按一次分享')
    } else if (outcome === 'failed') {
      save(made)
    }
  }

  const print = (made: Blob) => setPrinting({ url: URL.createObjectURL(made), format: choices.format })

  const picked = [...all, ...colors].find(({ key }) => key === selected)
  const pickedPiece = all.find(({ key }) => key === selected)
  const pickedWords = pickedPiece ? pieceWords(pickedPiece) : picked && 'hex' in picked ? picked.name || picked.hex : ''
  const nothing = all.length === 0 && colors.length === 0
  const status = lost ? undefined : notice || (previews.waiting + pictures.waiting > 0 ? '照片載入中…' : undefined)

  return (
    <>
      <div className="desk__main board-stage">
        <BoardPreview ref={canvas} layout={layout} label={`${choices.title || '材質板'}，${all.length} 件${colors.length > 0 ? `、${colors.length} 個顏色` : ''}`} listId={listId} selected={picked ? selected : ''} onSelect={setSelected} />
      </div>
      <div className="desk__side board-controls">
        <div className="board-switches">
          <Switch label="排法" options={styleOptions} value={choices.style} onPick={(style) => change({ ...choices, style })} />
          <Switch label="版面" options={formatOptions} value={choices.format} onPick={(format) => change({ ...choices, format })} />
        </div>
        {children}
        <BoardPieces
          shown={shown}
          listId={listId}
          selected={selected}
          onSelect={setSelected}
          onPutBack={(key) => {
            if (!isFull(shown, key)) {
              change(putBack(choices, key))
            }
          }}
        />
        <div className="board-heading">
          <label className="field">
            <span>標題</span>
            <input className="input" maxLength={longestTitle} value={choices.title} onChange={(event) => change({ ...choices, title: event.target.value })} />
          </label>
          {source.titles.length > 1 && (
            <div className="chip-row" role="group" aria-label="用哪個名稱當標題">
              {source.titles.map((title) => (
                <button key={title} type="button" className={`chip-link${choices.title === title ? ' chip-link--active' : ''}`} aria-pressed={choices.title === title} onClick={() => change({ ...choices, title })}>
                  <span className="chip-link__text">{title}</span>
                </button>
              ))}
            </div>
          )}
          {(owner.logo || owner.name) && (
            <label className="checkbox">
              <input type="checkbox" checked={choices.studio} onChange={(event) => change({ ...choices, studio: event.target.checked })} />
              <span>放上{owner.logo ? '工作室標誌' : `「${owner.name}」`}</span>
            </label>
          )}
        </div>
      </div>
      {picked ? (
        <ActionBar status={pickedWords}>
          {pickedPiece && (
            <button type="button" className="button button--secondary board-act" disabled={pickedPiece === lead} onClick={() => change({ ...choices, lead: selected })}>
              當主照
            </button>
          )}
          <button type="button" className="button button--secondary board-act" disabled={!canMove(shown, selected, -1)} onClick={() => change(moved(choices, shown, selected, -1))}>
            往前
          </button>
          <button type="button" className="button button--secondary board-act" disabled={!canMove(shown, selected, 1)} onClick={() => change(moved(choices, shown, selected, 1))}>
            往後
          </button>
          <button
            type="button"
            className="button button--secondary board-act"
            onClick={() => {
              change(leaveOut(choices, selected))
              setSelected('')
            }}
          >
            不放
          </button>
          <button type="button" className="button button--primary board-act" onClick={() => setSelected('')}>
            好了
          </button>
        </ActionBar>
      ) : (
        <ActionBar
          status={status}
          notice={
            lost && (
              <p className="board-lost" role="alert">
                <span>{missing.length > 0 ? `${missing.length} 張照片沒讀到` : '工作室標誌沒讀到'}</span>
                <button type="button" className="button button--secondary button--small" onClick={pictures.retry}>
                  再試一次
                </button>
              </p>
            )
          }
        >
          <button type="button" className="button button--secondary" disabled={!ready || nothing || busy} onClick={() => void withImage(print)}>
            列印
          </button>
          {canShare && (
            <button type="button" className="button button--secondary" disabled={!ready || nothing || busy} onClick={() => void withImage(save)}>
              下載
            </button>
          )}
          <button type="button" className="button button--primary" disabled={!ready || nothing || busy} aria-busy={busy} onClick={() => void withImage(canShare ? share : save)}>
            {canShare ? '分享圖片' : '下載圖片'}
          </button>
        </ActionBar>
      )}
      {printing && <PrintSheet key={printing.url} {...printing} />}
    </>
  )
}

export default BoardEditor

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import PhotoUploader from './PhotoUploader.tsx'

vi.mock('./PhotoMarkup.tsx', () => ({
  default: ({ onSave }: { onSave: (file: File) => Promise<void> }) => (
    <button type="button" onClick={() => void onSave(new File(['m'], 'marked.png', { type: 'image/png' }))}>
      儲存標註
    </button>
  ),
}))

function Owner({ upload }: { upload: (file: File) => Promise<{ id: number }> }) {
  const [ids, setIds] = useState([7])
  return (
    <>
      <PhotoUploader markup upload={upload} photoIds={ids} onChange={setIds} />
      <output data-testid="ids">{ids.join(',')}</output>
    </>
  )
}

it('keeps a photo that finishes uploading while a markup is being saved', async () => {
  let finishMarkup: (photo: { id: number }) => void = () => undefined
  const upload = vi.fn((file: File) =>
    file.name === 'marked.png' ? new Promise<{ id: number }>((resolve) => (finishMarkup = resolve)) : Promise.resolve({ id: 8 }),
  )
  render(<Owner upload={upload} />)
  fireEvent.click(screen.getByRole('button', { name: '標註' }))
  fireEvent.click(screen.getByRole('button', { name: '儲存標註' }))
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
    target: { files: [new File(['x'], 'site.jpg', { type: 'image/jpeg' })] },
  })
  await waitFor(() => expect(screen.getByTestId('ids')).toHaveTextContent('7,8'))
  await act(async () => finishMarkup({ id: 9 }))
  expect(screen.getByTestId('ids')).toHaveTextContent('9,8')
})

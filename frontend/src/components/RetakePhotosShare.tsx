import type { MissingPhotoItem } from '../api/types.ts'
import { type MissingPhotosCrew, retakePhotosMessage } from '../lib/missingPhotos.ts'
import { shareUrl } from '../lib/share.ts'
import ShareActions from './ShareActions.tsx'

type Props = { crew: MissingPhotosCrew; items: MissingPhotoItem[]; token: string }

function RetakePhotosShare({ crew, items, token }: Props) {
  return <ShareActions token={token} title="請師傅補拍" previewLabel="預覽師傅畫面" message={retakePhotosMessage(crew, items, shareUrl(token))} />
}

export default RetakePhotosShare

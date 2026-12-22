import { thumbUrl } from '../api/client.ts'

type Props = { photoIds: number[]; referencePhotoIds: number[]; srcFor: (id: number) => string }

function PhotoGroup({ ids, alt, srcFor }: { ids: number[]; alt: string; srcFor: (id: number) => string }) {
  return (
    <div className="photo-grid">
      {ids.map((id) => (
        <a key={id} href={srcFor(id)} target="_blank" rel="noreferrer">
          <img src={thumbUrl(srcFor(id))} alt={alt} loading="lazy" />
        </a>
      ))}
    </div>
  )
}

function IntakePhotos({ photoIds, referencePhotoIds, srcFor }: Props) {
  return (
    <>
      {photoIds.length > 0 && <PhotoGroup ids={photoIds} alt="現況照片" srcFor={srcFor} />}
      {referencePhotoIds.length > 0 && (
        <>
          <p>喜歡風格的參考照片：</p>
          <PhotoGroup ids={referencePhotoIds} alt="參考照片" srcFor={srcFor} />
        </>
      )}
    </>
  )
}

export default IntakePhotos

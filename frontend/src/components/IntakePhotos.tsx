import PhotoLinks from './PhotoLinks.tsx'

type Props = { photoIds: number[]; referencePhotoIds: number[]; srcFor: (id: number) => string }

function IntakePhotos({ photoIds, referencePhotoIds, srcFor }: Props) {
  return (
    <>
      <PhotoLinks ids={photoIds} srcFor={srcFor} alt="現況照片" />
      {referencePhotoIds.length > 0 && (
        <>
          <p>喜歡風格的參考照片：</p>
          <PhotoLinks ids={referencePhotoIds} srcFor={srcFor} alt="參考照片" />
        </>
      )}
    </>
  )
}

export default IntakePhotos

type SignatureImageProps = {
  src: string
  name: string
}

function SignatureImage({ src, name }: SignatureImageProps) {
  return (
    <figure className="signature">
      <img src={src} alt={`${name} 的簽名`} />
      <figcaption className="muted">{name} 簽名</figcaption>
    </figure>
  )
}

export default SignatureImage

function ErrorText({ message }: { message: string }) {
  if (!message) {
    return null
  }
  return (
    <p className="error-text" role="alert">
      {message}
    </p>
  )
}

export default ErrorText

import CallReturn from './phone/CallReturn.tsx'
import QuickSender from './quick/QuickSender.tsx'

function AfterSignIn() {
  return (
    <>
      <QuickSender />
      <CallReturn />
    </>
  )
}

export default AfterSignIn

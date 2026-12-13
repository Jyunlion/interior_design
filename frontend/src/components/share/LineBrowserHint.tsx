import { isLineInAppBrowser } from '../../lib/lineBrowser.ts'

function LineBrowserHint() {
  if (!isLineInAppBrowser(navigator.userAgent)) {
    return null
  }
  return <p className="hint no-print">LINE 裡無法直接加入行事曆，請點右上角「⋯」選「以預設瀏覽器開啟」</p>
}

export default LineBrowserHint

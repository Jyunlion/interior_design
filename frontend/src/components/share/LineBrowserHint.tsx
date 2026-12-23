import { isLineInAppBrowser } from '../../lib/lineBrowser.ts'

function LineBrowserHint({ action = '直接加入行事曆' }: { action?: string }) {
  if (!isLineInAppBrowser(navigator.userAgent)) {
    return null
  }
  return <p className="hint no-print">LINE 裡無法{action}，請點右上角「⋯」選「以預設瀏覽器開啟」</p>
}

export default LineBrowserHint

import { moveInAnchor } from './casePlaces.ts'
import { daysAwayPath } from './awayDays.ts'
import { problemReportsPath } from './problemReportsPath.ts'
import { wrapUpPath } from './wrapUpPath.ts'

export type AppFeature = { name: string; to: string; words: string }

export const appFeatures: AppFeature[] = [
  { name: '作品集', to: '/catalog/portfolio', words: '作品 完工照 傳作品集 公開' },
  { name: '靈感圖庫', to: '/catalog/inspiration', words: '靈感 參考圖 風格 照片' },
  { name: '材料庫', to: '/catalog/materials', words: '材料 建材 樣板 色卡 廠商' },
  { name: '材料庫的材質板', to: '/catalog/materials/board', words: '材質板 樣品 色票 拼貼 圖片' },
  { name: '借來的樣品', to: '/catalog/materials/samples', words: '樣品 磁磚板 木皮 布樣 色卡 借 還 廠商 歸還' },
  { name: '報價項目庫', to: '/catalog', words: '項目庫 單價 套組 素材庫 工程項目 漲價 調價' },
  { name: '工班行程', to: '/schedule', words: '行程 排程 看板 行事曆 進場 工期' },
  { name: '傳下週行程', to: '/schedule/week', words: '週行程 通知師傅 LINE 進場 確認' },
  { name: '接下來半年', to: '/schedule/half-year', words: '半年 接案 開工 檔期 同時幾案 太滿 空檔' },
  { name: '到場清單', to: '/site-visit', words: '今天去工地要看什麼 工地 到場 巡場 檢查 要拍 要問 清單' },
  { name: '今天收尾', to: wrapUpPath, words: '收工 收尾 下班 日誌 沒寫 明天 確認 今天還沒' },
  { name: '師傅通訊錄', to: '/crews', words: '工班 師傅 電話 廠商 聯絡 電話講好 記下講好的 電話確認' },
  { name: '我不在的日子', to: daysAwayPath, words: '不在 請假 休假 出國 出門 旅行 回老家 放假 休息 告訴業主' },
  { name: '停工公告', to: '/studio/stop-notices', words: '停工 放假 過年 春節 公告' },
  { name: '洽談中的客人', to: '/intakes', words: '新客 需求調查 問卷 見面' },
  { name: '設計中的案件', to: '/design-board', words: '設計 進度 開工 拖到 設計時程 等業主 提案 期限' },
  { name: '業主回饋', to: '/feedback', words: '回饋 評價 滿意度 評分' },
  { name: '還沒到場的料', to: '/materials', words: '叫料 到貨 材料 材料未到貨 未到貨 訂料 選材 自備品' },
  { name: '收支', to: '/money', words: '收款 付款 請款 毛利 未收' },
  { name: '各案毛利與結案檢討', to: '/money#margins', words: '結案檢討 賺多少 毛利 超支 報太少 報少了 回顧 下次報價' },
  { name: '這次要付誰', to: '/money/pay', words: '付師傅 轉帳 匯款 工錢 付款 銀行帳號' },
  { name: '材料行月結對帳', to: '/money/vendors', words: '月結 對帳單 帳單 廠商 建材行 五金行 材料行 付材料 請款單' },
  { name: '對帳', to: '/money/reconcile', words: '銀行 網銀 匯款 收支' },
  { name: '月報', to: '/money/report', words: '每月 收支 報表' },
  { name: '現金流預估', to: '/money/cash-flow', words: '現金 收支 週轉 試算 再接一案 撐得住' },
  { name: '今年賺到哪了', to: '/money/goal', words: '年度目標 目標 今年賺多少 想賺多少 還差幾案 要不要接 降價 年收入 賺多少' },
  { name: '工作室開銷', to: '/money/studio-costs', words: '固定開銷 房租 助理 薪水 勞健保 軟體 支出' },
  { name: '營業稅期別', to: '/money/tax', words: '發票 報稅 營業稅 401' },
  { name: '年度收支總表', to: '/money/year', words: '整年 收支 報表' },
  { name: '付款對象年度彙總', to: '/money/payees', words: '扣繳 師傅 報稅' },
  { name: '勞務報酬單', to: '/money/payees', words: '勞報單 師傅 簽回 收據 扣繳 沒開發票' },
  { name: '年底結帳檢查', to: '/money/year-end', words: '年底 結帳 報稅' },
  { name: '工作室資料', to: '/studio', words: '設定 品牌 聯絡 備份' },
  { name: '工作室名稱、標誌與主色', to: '/studio/brand', words: '品牌 標誌 logo 主色 品牌色 顏色 店名' },
  { name: '工作室聯絡方式', to: '/studio/contact', words: '電話 LINE 統編 統一編號 地址 聯絡' },
  { name: '匯款帳號', to: '/studio/bank', words: '銀行 帳戶 戶名 轉帳 收款帳號' },
  { name: '報價預設', to: '/studio/quote', words: '備註 條款 不含項目 有效天數 期限 目標毛利 毛利率 營業稅 含稅 發票' },
  { name: '訊息口氣', to: '/studio/wording', words: 'LINE 訊息 口氣 語氣 稱呼 您好 師傅 大哥 開頭 結尾 署名 簽名檔 範本' },
  { name: '備份', to: '/studio/backup', words: '下載資料 匯出 自動備份' },
  { name: '回報的問題', to: problemReportsPath, words: '回報 卡住 問題 開發者 壞掉 建議' },
  { name: '訂閱行事曆', to: '/studio/calendar', words: '行事曆 Google iPhone 日曆 同步' },
  { name: '登出所有裝置', to: '/studio/devices', words: '登出 裝置 手機不見 密碼' },
  { name: '保養與使用須知', to: '/studio/care-guides', words: '保養 保固 清潔 點交' },
  { name: '各工種的施工要求', to: '/studio/work-standards', words: '施工標準 工法 驗收' },
  { name: '離開前要看的地方', to: '/studio/leave-checks', words: '離場檢查 收工 關水 關電 鎖門 垃圾 下班' },
  { name: '接手前要看的地方', to: '/studio/take-over-checks', words: '交接 接手 進場 工種 前一個工種 誰弄壞的' },
  { name: '封起來前要拍的照片', to: '/studio/photo-lists', words: '拍照清單 隱蔽工程' },
  { name: '調價後的報價', to: '/catalog/price-check', words: '漲價 調價 舊報價 重算 單價 材料變貴' },
  { name: '待辦範本', to: '/studio/todo-templates', words: '待辦 範本 提醒' },
  { name: '已封存案件', to: '/?archived=true', words: '封存 完工 舊案' },
]

export type CaseFeature = { name: string; path: string; words: string }

export const caseFeatures: CaseFeature[] = [
  { name: '給鄰居的施工公告', path: 'notice', words: '鄰居公告 公告 管委會 電梯 大樓 噪音 社區 張貼' },
  { name: '印施工單貼工地', path: 'wall', words: '施工單 貼工地 QR 掃碼 列印' },
  { name: '搬家前要辦的事', path: `?tab=schedule#${moveInAnchor}`, words: '搬家 入住 搬進去 網路 瓦斯 清潔' },
  { name: '需求清單', path: 'needs', words: '需求 想要 不要' },
  { name: '第一次見面要問的', path: 'first-meeting', words: '見面 初次 訪談 問題' },
  { name: '準備這次要談的', path: 'agenda', words: '開會 會議 議程 見面' },
  { name: '丈量尺寸', path: 'measurements', words: '丈量 尺寸 坪數 梁 窗' },
  { name: '概算', path: 'estimate', words: '估價 抓預算 粗估 大概多少' },
  { name: '開關插座表', path: 'outlets', words: '插座 開關 弱電' },
  { name: '燈具表', path: 'lights', words: '燈 燈具 照明 色溫 迴路' },
  { name: '室內門表', path: 'doors', words: '房門 木門 門片 門鎖 門把' },
  { name: '冷氣配置表', path: 'aircons', words: '空調 噸數 室外機 室內機' },
  { name: '櫃體表', path: 'cabinets', words: '櫃子 衣櫃 鞋櫃 系統櫃 木作櫃' },
  { name: '收納夠不夠', path: 'storage', words: '收納 東西放哪 鞋子 衣服' },
  { name: '面材表', path: 'surfaces', words: '油漆 壁紙 地板 磁磚 牆面 色號' },
  { name: '軟裝採購', path: 'furnishings', words: '軟裝 家具 窗簾 沙發 地毯 掛畫' },
  { name: '各空間總覽', path: 'spaces', words: '空間 房間 每一間' },
  { name: '案件的材質板', path: 'board', words: '材質板 拼貼 樣品' },
  { name: '去挑材料', path: 'showroom', words: '挑材料 建材行 門市 展示間 選材行程' },
  { name: '定案總覽', path: 'final', words: '定案 最後版本 決定好的' },
  { name: '設計定案說明書', path: 'handbook', words: '說明書 定案說明 設計書 整本' },
  { name: '同角度拍照', path: 'spots', words: '拍照 縮時 前後對照 固定角度' },
  { name: '寫施工日誌', path: 'site-logs/new', words: '日誌 工地紀錄' },
  { name: '本週進度', path: 'weekly', words: '週報 進度報告 傳進度' },
  { name: 'LINE 對話整理', path: 'line', words: '匯入對話 聊天紀錄' },
  { name: '新增變更單', path: 'change-orders/new', words: '變更單 追加 追減' },
  { name: '逐間拍缺失', path: 'walk', words: '驗收 走一圈 走查 複驗' },
  { name: '結算單', path: 'settlement', words: '結算 尾款 完工' },
  { name: '確認紀錄', path: 'history', words: '歷程 誰確認 簽名紀錄 爭議' },
  { name: '這一案的結案檢討', path: 'lookback', words: '結案檢討 檢討 回顧' },
]

export function caseFeaturePath(caseId: number, { path }: CaseFeature): string {
  return `/cases/${caseId}${path.startsWith('?') ? '' : '/'}${path}`
}

const mostShown = 4

const plain = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '')

function find<T extends { name: string; words: string }>(features: T[], query: string): T[] {
  const wanted = plain(query)
  if (wanted.length < 2) {
    return []
  }
  const rankOf = ({ name, words }: T) => {
    if (plain(name).includes(wanted)) {
      return 0
    }
    if (wanted.includes(plain(name))) {
      return 1
    }
    return words.split(' ').some((word) => plain(word).startsWith(wanted)) ? 2 : 3
  }
  return features
    .map((feature) => ({ feature, rank: rankOf(feature) }))
    .filter(({ rank }) => rank < 3)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, mostShown)
    .map(({ feature }) => feature)
}

export const findFeatures = (query: string) => find(appFeatures, query)

export const findCaseFeatures = (query: string) => find(caseFeatures, query)

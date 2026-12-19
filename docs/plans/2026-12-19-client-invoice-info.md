# 業主發票資訊與一鍵複製開票資料（#317）

- 日期：2026-12-19
- 狀態：完成
- PR：[#371](https://github.com/Jyunlion/interior_design/pull/371)

## 目標
有開發票的設計師（工作室勾「我會開立發票」，#221）收款後要到財政部電子發票平台或加值中心開票，每次都要問業主抬頭、統編或載具，再自己把含稅金額拆成銷售額與稅額。讓每個案件記下業主的發票資訊、業主能在請款連結自己填，收款後在「還沒開發票」清單與收款紀錄一鍵複製開票資料。

## 範圍
- 包含：
  - 案件的發票資訊：個人／公司；公司填抬頭（≤ 60 字）與統一編號（8 碼、檢查碼）；個人填買受人姓名（選填，預設用業主姓名）與手機條碼載具（選填）。
  - 設計師在編輯案件頁編輯（只在工作室開票時出現），業主填寫的資料標「業主填寫」。
  - 業主請款連結（`payment` 類）在工作室開票時出現可收合的「發票資訊」表單：還沒填時展開、已填時收合並可修改。
  - 收支頁「還沒開發票」每筆與案件請款頁每筆未開發票的收款紀錄有「複製開票資料」。
  - 案件 JSON 匯出與完整備份自動帶到（`cases` 新欄位）；同業分享（peer）連結不帶發票資訊。
- 不包含：電子發票 API 開立、email 寄送發票、結算單連結上的表單、捐贈碼、自然人憑證載具。

## 設計方向
- 依 `docs/design.md` 使用體驗：沿用 `fieldset`、`field`、`segmented` 分段按鈕、`ShareFold` 收合、`button--small` 的複製按鈕與複製後「已複製」狀態（同 `BankAccount`），不新增顏色。
- 案件表單：「發票資訊」fieldset 放在備註之後；先用分段按鈕（`segmented`，44px 觸控）選「不填／個人／公司」，業主端只有「個人／公司」，選公司才出現抬頭與統編、選個人才出現姓名與載具；統編輸入 `inputMode="numeric"`、`maxLength=8`。來源是業主時在 legend 旁顯示「業主填寫」徽章，設計師改過儲存後變成設計師。
- 業主請款頁：在回報匯款下面一個 `ShareFold`「發票資訊」，沒填過預設展開並提示「要開發票給誰？填一次，之後每期都用這份」；填過顯示摘要（例：公司・木與光股份有限公司・統編 22099131）並收合，展開可修改。送出後顯示「已收到發票資訊」。
- 複製按鈕：「還沒開發票」每列發票號碼欄下方、案件收款紀錄每列「修改」旁；案件沒填發票資訊時仍可複製（買受人寫業主姓名、標「（未填發票資訊）」）。複製失敗顯示「無法自動複製」提示。

## 文件整理
- 無（`docs/plans/2026-12-15-uninvoiced-payments.md`、`2026-12-19-tax-period-report.md` 與程式碼相符）。

## 假設與決策
- **存在 `cases` 新欄位而非新資料表**：一個案件只有一份發票資訊，備份是整表 `to_jsonb` 傾印，新欄位自動進完整備份與還原，案件 JSON 匯出也透過 `Case.invoiceInfo` 帶到，不必加還原測試的種子資料表。
- **統一編號檢查碼**依財政部 112 年（2023）公告的新邏輯（因號碼將用罄，檢查邏輯由「可被 10 整除」改為「可被 5 整除」；參考 [Deloitte 稅務新知 2023-05-16](https://www2.deloitte.com/content/dam/Deloitte/tw/Documents/tax/taxnews/tw-taxnews-20230516-1.pdf)、[整理說明](https://hackmd.io/@CynthiaChuang/Check-Tax-ID-Number)）：8 位數字分別乘上權數 1,2,1,2,1,2,4,1，每個乘積的十位數與個位數相加後加總為 Z；Z 可被 5 整除即正確。第 7 位數為 7 時，乘積 28 的 2+8=10 可取 1 或 0，所以 Z 或 Z+1 可被 5 整除都算正確。前後端都驗（`domain.ValidBusinessID`、`lib/invoiceInfo.ts`）。
- **個人只支援手機條碼載具**：格式 `/` 加 7 碼 `0-9A-Z.+-`（輸入自動轉大寫）。email 要靠加值中心會員載具，各家不同，先不做；沒有載具時由設計師自行開紙本或交付。
- **來源**：`invoice_source` 為 `designer` 或 `client`；誰最後儲存就記誰。業主可以覆寫設計師填的資料（請款頁標明「若要修改請直接改」），設計師會在案件表單與複製文字前看到「業主填寫」。
- **清空**：設計師選「不填」會清掉全部欄位；業主端不能清空（只能改）。
- **業主端只在 `payment` 連結出現**，且只在工作室開票時；回應只帶該案件自己的發票資訊（leak sweep 驗另一案的資料不出現）。分享頁 JSON 不帶 `source`、`updatedAt`。
- **品名**：依款項類型 `construction` →「室內裝修工程款」、`design` →「室內設計費」、`advance` →「代墊款」，括號帶款項名稱，例「室內裝修工程款（第 2 期）」。
- **金額**：以收款紀錄金額為含稅金額，前端用與 `domain.SplitTaxIncluded` 相同的四捨五入（105 為奇數，不會出現剛好 .5）拆銷售額與稅額。
- **複製文字**（公司）：
  ```
  買受人：XX股份有限公司
  統一編號：12345678
  品名：室內裝修工程款（第 2 期）
  金額（含稅）：NT$ 105,000
  銷售額：100,000
  稅額：5,000
  ```
  個人：`買受人：王小明`、有載具時 `載具：/ABC1234`，其餘同上；業主填寫的資料不另加註。

## 技術設計
- schema（附加在 `schema.sql` 尾端）：`cases.invoice_buyer_type`、`invoice_buyer_name`、`invoice_tax_id`、`invoice_carrier`、`invoice_source`（皆 `TEXT NOT NULL DEFAULT ''`）、`invoice_updated_at TEXT`。
- `domain.ValidBusinessID(string) bool`、`domain.ValidMobileBarcode(string) bool`。
- store：`InvoiceInfoInput{buyerType, buyerName, taxId, carrier}`、`InvoiceInfo{…, source, updatedAt}`；`Case.InvoiceInfo *InvoiceInfo`（沒填為 `null`）；`SetCaseInvoiceInfo(ctx, caseID, input, source)`；`UninvoicedPayment.InvoiceInfo`。
- API：
  - `PUT /api/cases/{id}/invoice-info`（設計師）body `InvoiceInfoInput`，`buyerType` 空字串表示清除，回傳 `Case`。
  - `PUT /api/share/{token}/invoice-info`（業主，`limitShareWrite`）只接受 `payment` 類連結且工作室開票，`buyerType` 必填，回傳分享頁內容。
  - `GET /api/share/{token}`（`payment` 類、工作室開票時）多 `invoiceInfo: { buyerType, buyerName, taxId, carrier } | null`、`invoiceInfoEnabled: true`。
  - `GET /api/uninvoiced-payments` 每筆多 `invoiceInfo`、`clientName`。
- 前端：`lib/invoiceInfo.ts`（驗證、正規化、摘要、複製文字、拆稅）、`components/InvoiceInfoFields.tsx`（表單欄位，案件表單與業主頁共用）、`components/CopyInvoiceDetails.tsx`、`components/share/ShareInvoiceInfo.tsx`、`CaseFormPage`、`UninvoicedPayments`、`case/PaymentsTab`、業主請款頁；`inputs.ts` 新增 `invoiceInfoInput`，`frontend_contract_test.go` 加 `InvoiceInfoInput`。

## 步驟
1. [x] domain 檢查碼與載具驗證與測試 — `backend/internal/domain/invoice_info.go`
2. [x] schema、store、設計師與業主 API、分享頁、未開發票清單與測試 — `backend/internal/store/invoice_info.go`、`backend/internal/httpapi/invoice_info.go`
3. [x] leak sweep 加業主發票資訊與另一案資料的 canary
4. [x] 前端 lib、元件、案件表單、業主請款頁、收支頁與請款頁複製與測試
5. [x] 文件：README 功能

## 驗證方式
- 測試：`domain/invoice_info_test.go`、`httpapi/invoice_info_test.go`（設計師存取與清除、驗證 400、業主寫入標 client、非付款連結 400／工作室未開票 400、分享頁只在開票時出現、匯出帶到、未開發票清單帶資訊）、`share_leak_sweep_test.go`、`frontend_contract_test.go`、`lib/invoiceInfo.test.ts`、`CaseFormPage.test.tsx`、`UninvoicedPayments`／`ReceivablesPage.test.tsx`、業主請款頁測試。
- 指令：wf-verify 相關測試、lint、typecheck、build、size。

## 風險
- 業主可覆寫設計師填的資料；以「業主填寫」標示提醒設計師開票前看一眼。
- 一筆收款要開多張發票（例如分公司分攤）時仍需手動處理。

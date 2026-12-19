package httpapi

import (
	"encoding/csv"
	"net/http"
	"strconv"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var ledgerHeader = []string{"日期", "類型", "案件", "對象", "項目", "工種", "金額", "狀態", "備註", "發票／收據號碼", "付款日", "付款方式", "末五碼", "發票狀態"}

func (a *api) exportLedger(w http.ResponseWriter, r *http.Request) {
	month := r.URL.Query().Get("month")
	start, err := store.ParseLedgerMonth(month)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	entries, err := a.store.Ledger(r.Context(), start)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="ledger-`+month+`.csv"`)
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write([]byte("\xef\xbb\xbf"))
	writer := csv.NewWriter(w)
	_ = writer.Write(ledgerHeader)
	for _, entry := range entries {
		_ = writer.Write(ledgerRow(entry))
	}
	writer.Flush()
}

func ledgerRow(entry store.LedgerEntry) []string {
	kind, status, note := "收入", "已收", entry.Note
	if entry.Advance {
		kind = "代墊款收回"
	}
	if entry.Kind == store.LedgerExpense {
		kind, status = "支出", "已付"
		if entry.Advance {
			kind = "代墊支出"
		}
		if !entry.Paid {
			status = "未付"
		}
	}
	switch entry.Kind {
	case store.LedgerDepositPaid:
		kind, status = "押金支付", "已付"
	case store.LedgerClientRefund:
		kind, status = "業主退款", "已退"
	case store.LedgerDepositRefund:
		kind, status = "押金退還", "已退"
		if entry.Withheld > 0 {
			note = strings.TrimSpace("被扣 " + strconv.FormatInt(entry.Withheld, 10) + " 元 " + note)
		}
	}
	return []string{
		entry.Date,
		kind,
		spreadsheetSafe(entry.CaseName),
		spreadsheetSafe(entry.Counterparty),
		spreadsheetSafe(entry.Item),
		spreadsheetSafe(entry.Trade),
		strconv.FormatInt(entry.Amount, 10),
		status,
		spreadsheetSafe(strings.ReplaceAll(note, "\r\n", "\n")),
		spreadsheetSafe(entry.ReceiptNo),
		entry.PaidOn,
		paymentMethodLabels[entry.Method],
		entry.AccountLast5,
		invoiceStatus(entry),
	}
}

func invoiceStatus(entry store.LedgerEntry) string {
	switch {
	case entry.Kind != store.LedgerIncome:
		return ""
	case strings.TrimSpace(entry.ReceiptNo) != "":
		return "已開"
	case entry.InvoiceNotNeeded:
		return "不用開"
	default:
		return "未開"
	}
}

var paymentMethodLabels = map[store.PaymentMethod]string{
	store.PaymentMethodTransfer: "匯款",
	store.PaymentMethodCash:     "現金",
	store.PaymentMethodCheck:    "支票",
	store.PaymentMethodOther:    "其他",
}

func spreadsheetSafe(value string) string {
	if value != "" && strings.ContainsRune("=+-@\t\r", rune(value[0])) {
		return "'" + value
	}
	return value
}

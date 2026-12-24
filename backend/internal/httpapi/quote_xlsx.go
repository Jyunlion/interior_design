package httpapi

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"strings"
	"unicode"

	"github.com/Jyunlion/interior_design/backend/internal/quotexlsx"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const xlsxContentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

func (a *api) exportQuoteXLSX(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	ctx := r.Context()
	quote, err := a.store.GetQuote(ctx, id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	c, studio, validDays, err := a.xlsxCaseAndStudio(ctx, quote.CaseID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	payments, err := a.store.ListPaymentsForQuote(ctx, quote)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	totals, _, _, err := a.store.PaymentTotals(ctx, quote.CaseID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	document := quoteDocument(quote.ForClient(), c, studio, payments, validDays)
	if len(payments) > 0 {
		document.InstallmentsNote = installmentsBesideQuote(quote, payments, totals)
	}
	writeXLSX(w, document, fmt.Sprintf("報價單-%s-v%d.xlsx", fileNamePart(c.Name), quote.Version), fmt.Sprintf("quote-%d-v%d.xlsx", quote.ID, quote.Version))
}

func (a *api) exportChangeOrderXLSX(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	ctx := r.Context()
	order, err := a.store.GetChangeOrder(ctx, id)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	c, studio, _, err := a.xlsxCaseAndStudio(ctx, order.CaseID)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	order.Items = store.ItemsForClient(order.Items)
	document := changeOrderDocument(order, c, studio)
	writeXLSX(w, document, fmt.Sprintf("變更單-%s-%d.xlsx", fileNamePart(c.Name), order.Number), fmt.Sprintf("change-order-%d.xlsx", order.ID))
}

func (a *api) xlsxCaseAndStudio(ctx context.Context, caseID int64) (store.Case, quotexlsx.Studio, int, error) {
	c, err := a.store.GetCase(ctx, caseID)
	if err != nil {
		return store.Case{}, quotexlsx.Studio{}, 0, err
	}
	studio, err := a.store.GetStudio(ctx)
	if err != nil {
		return store.Case{}, quotexlsx.Studio{}, 0, err
	}
	logo, err := a.store.StudioLogoFile(ctx)
	return c, xlsxStudio(studio, logo), studio.QuoteValidDays, err
}

func writeXLSX(w http.ResponseWriter, document quotexlsx.Document, fileName, fallback string) {
	var buffer bytes.Buffer
	if err := document.Write(&buffer); err != nil {
		writeStoreError(w, err)
		return
	}
	w.Header().Set("Content-Type", xlsxContentType)
	w.Header().Set("Content-Disposition", attachmentDisposition(fileName, fallback))
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(buffer.Bytes())
}

func attachmentDisposition(fileName, fallback string) string {
	encoded := strings.TrimPrefix(inlineDisposition(fileName), "inline; ")
	return `attachment; filename="` + fallback + `"; ` + encoded
}

func fileNamePart(name string) string {
	cleaned := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`/\:*?"<>|`, r) {
			return -1
		}
		return r
	}, strings.TrimSpace(name))
	if cleaned == "" {
		return "案件"
	}
	return cleaned
}

func xlsxStudio(studio store.Studio, logo *store.StudioLogoFile) quotexlsx.Studio {
	header := quotexlsx.Studio{Name: studio.Name, Phone: studio.Phone, TaxID: studio.TaxID, Address: studio.Address}
	if logo != nil {
		header.Logo = &quotexlsx.Logo{ContentType: logo.ContentType, Width: logo.Width, Height: logo.Height, Content: logo.Content}
	}
	return header
}

func xlsxLines(items []store.LineItemView) []quotexlsx.Line {
	lines := make([]quotexlsx.Line, len(items))
	for i, item := range items {
		lines[i] = quotexlsx.Line{
			Trade:         item.Trade,
			Space:         item.Space,
			Name:          item.Name,
			Spec:          item.BrandModel,
			Unit:          item.Unit,
			QuantityMilli: item.QuantityMilli,
			UnitPrice:     item.UnitPrice,
			Amount:        item.Amount,
			Note:          strings.TrimSpace(item.Note + "\n" + item.ListDetail),
		}
	}
	return lines
}

func caseFields(c store.Case, document ...quotexlsx.Field) []quotexlsx.Field {
	left := []quotexlsx.Field{{Label: "案名", Value: c.Name}, {Label: "業主", Value: c.ClientName}, {Label: "地址", Value: c.Address}}
	fields := make([]quotexlsx.Field, 0, len(left)+len(document))
	for i, field := range left {
		fields = append(fields, field)
		if i < len(document) {
			fields = append(fields, document[i])
		}
	}
	return fields
}

func quoteValidity(quote store.Quote, validDays int) string {
	if quote.Status == store.QuoteDraft {
		return fmt.Sprintf("送出後起算 %d 天", validDays)
	}
	return quote.ValidUntil
}

func quoteDocument(quote store.Quote, c store.Case, studio quotexlsx.Studio, payments []store.PaymentMilestone, validDays int) quotexlsx.Document {
	issued := quote.CreatedAt
	if quote.SentAt != nil {
		issued = *quote.SentAt
	}
	fields := caseFields(c,
		quotexlsx.Field{Label: "報價版本", Value: fmt.Sprintf("第 %d 版", quote.Version)},
		quotexlsx.Field{Label: "報價日期", Value: taipeiDay(issued)},
		quotexlsx.Field{Label: "有效期限", Value: quoteValidity(quote, validDays)},
	)
	installments := make([]quotexlsx.Installment, len(payments))
	for i, payment := range payments {
		installments[i] = quotexlsx.Installment{Name: payment.Name, Amount: payment.Amount}
	}
	return quotexlsx.Document{
		Title:        "報價單",
		Studio:       studio,
		IssuedAt:     issued,
		Fields:       fields,
		Lines:        xlsxLines(quote.Items),
		Subtotal:     quote.Subtotal,
		Discount:     quote.Discount,
		DesignCredit: quote.DesignCredit,
		TaxRate:      quote.TaxRate,
		Tax:          quote.Tax,
		Total:        quote.Total,
		Terms:        quote.Terms,
		Exclusions:   quote.Exclusions,
		Installments: installments,
	}
}

func changeOrderDocument(order store.ChangeOrder, c store.Case, studio quotexlsx.Studio) quotexlsx.Document {
	issued := order.CreatedAt
	if order.SentAt != nil {
		issued = *order.SentAt
	}
	days := quotexlsx.Field{Label: "工期"}
	if order.ExtraDays != 0 {
		days.Value = fmt.Sprintf("%+d 天", order.ExtraDays)
	}
	fields := caseFields(c,
		quotexlsx.Field{Label: "變更單", Value: fmt.Sprintf("第 %d 號　%s", order.Number, order.Title)},
		quotexlsx.Field{Label: "日期", Value: taipeiDay(issued)},
		days,
	)
	return quotexlsx.Document{
		Title:        "追加減變更單",
		Studio:       studio,
		IssuedAt:     issued,
		Fields:       fields,
		Lines:        xlsxLines(order.Items),
		Subtotal:     order.Subtotal,
		TaxRate:      order.TaxRate,
		Tax:          order.Tax,
		Total:        order.Total,
		Terms:        order.Reason,
		TermsHeading: "變更原因",
	}
}

package httpapi

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func signaturePNG(t *testing.T) (string, []byte) {
	t.Helper()
	var buffer bytes.Buffer
	if err := png.Encode(&buffer, image.NewGray(image.Rect(0, 0, 40, 20))); err != nil {
		t.Fatal(err)
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(buffer.Bytes()), buffer.Bytes()
}

func TestClientSignsQuoteChangeOrderAndAcceptance(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	dataURL, raw := signaturePNG(t)
	client := tc.anonymous()

	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "簽名測試"}, http.StatusCreated, &c)
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", c.ID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{item("水電", "全室配線", "式", 1000, 80000)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)

	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王先生", "signature": "data:image/jpeg;base64,AAAA"}, http.StatusBadRequest, nil)
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王先生", "signature": "data:image/png;base64," + base64.StdEncoding.EncodeToString([]byte("not a png"))}, http.StatusBadRequest, nil)
	huge := "data:image/png;base64," + strings.Repeat("A", 300*1024)
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王先生", "signature": huge}, http.StatusBadRequest, nil)
	client.do(http.MethodGet, "/api/share/"+quote.ShareToken+"/signature", nil, http.StatusNotFound, nil)

	var view shareView
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "王先生", "signature": dataURL}, http.StatusOK, &view)
	if view.Quote == nil || !view.Quote.Signed {
		t.Fatalf("signed quote: %+v", view.Quote)
	}
	contentType, body := client.fetch("/api/share/" + quote.ShareToken + "/signature")
	if contentType != "image/png" || !bytes.Equal(body, raw) {
		t.Fatalf("share signature: %s %d bytes", contentType, len(body))
	}
	if _, body := tc.fetch(fmt.Sprintf("/api/signatures/quote/%d", quote.ID)); !bytes.Equal(body, raw) {
		t.Fatal("designer quote signature differs")
	}
	client.do(http.MethodGet, fmt.Sprintf("/api/signatures/quote/%d", quote.ID), nil, http.StatusUnauthorized, nil)
	tc.do(http.MethodGet, fmt.Sprintf("/api/signatures/other/%d", quote.ID), nil, http.StatusNotFound, nil)

	var unsigned store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "加做吊櫃", "items": []map[string]any{item("木作", "吊櫃", "式", 1000, 12000)},
	}, http.StatusCreated, &unsigned)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", unsigned.ID), nil, http.StatusOK, &unsigned)
	client.do(http.MethodPost, "/api/share/"+unsigned.ShareToken+"/reject", map[string]string{"name": "王先生", "reason": "太貴"}, http.StatusOK, nil)

	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), map[string]any{
		"title": "加做層板", "items": []map[string]any{item("木作", "層板", "式", 1000, 3000)},
	}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	client.do(http.MethodPost, "/api/share/"+order.ShareToken+"/confirm", map[string]string{"name": "王先生", "signature": dataURL}, http.StatusOK, &view)
	if view.ChangeOrder == nil || !view.ChangeOrder.Signed {
		t.Fatalf("signed change order: %+v", view.ChangeOrder)
	}
	var orders []store.ChangeOrder
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/change-orders", c.ID), nil, http.StatusOK, &orders)
	for _, listed := range orders {
		if listed.Signed != (listed.ID == order.ID) {
			t.Fatalf("listed change order signed flag: %+v", listed)
		}
	}

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", c.ID), nil, http.StatusOK, &link)
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", map[string]string{"name": "王先生", "signature": dataURL}, http.StatusOK, nil)
	var accepted store.CaseWithSummary
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusOK, &accepted)
	if !accepted.AcceptanceSigned {
		t.Fatalf("acceptance not signed: %+v", accepted.Case)
	}
	if _, body := client.fetch("/api/share/" + link.Token + "/signature"); !bytes.Equal(body, raw) {
		t.Fatal("acceptance signature differs")
	}

	var backup fullExport
	tc.do(http.MethodGet, "/api/export", nil, http.StatusOK, &backup)
	if len(backup.Cases) != 1 || len(backup.Cases[0].Signatures) != 3 {
		t.Fatalf("exported signatures: %+v", backup.Cases)
	}

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", c.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/cases/%d", c.ID), nil, http.StatusNoContent, nil)
}

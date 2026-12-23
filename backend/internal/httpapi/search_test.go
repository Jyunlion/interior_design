package httpapi

import (
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) search(query string) store.SearchResults {
	tc.t.Helper()
	var results store.SearchResults
	tc.do(http.MethodGet, "/api/search?q="+url.QueryEscape(query), nil, http.StatusOK, &results)
	return results
}

func searchSummary(results store.SearchResults) string {
	parts := []string{}
	for _, group := range results.Groups {
		for _, hit := range group.Hits {
			parts = append(parts, fmt.Sprintf("%s:%s:%s", group.Kind, hit.CaseName, hit.Title))
		}
	}
	return strings.Join(parts, " | ")
}

func TestSearchAcrossRecords(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.anonymous().do(http.MethodGet, "/api/search?q=漏水", nil, http.StatusUnauthorized, nil)
	tc.login()

	home := tc.caseWithConfirmedQuote(100000)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", home), map[string]any{
		"name": "王公館", "clientName": "王小明", "clientPhone": "0912-345-678", "address": "台北市信義區松仁路 1 號",
	}, http.StatusOK, nil)
	office := tc.newCase("林辦公室")

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", home), store.SiteLogInput{LogDate: "2026-11-20", Summary: "拆除完成，發現主臥浴室漏水，已通知水電"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", office), store.SiteLogInput{LogDate: "2026-11-21", Summary: "茶水間漏水檢查"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", office), store.SiteLogInput{LogDate: "2026-11-22", Summary: "100% 完成_油漆"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", home), map[string]any{
		"title": "浴室防水加強", "reason": "拆除後發現舊管線", "items": []map[string]any{item("防水", "彈性水泥防水層", "坪", 3000, 2500)},
	}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", home), store.TodoInput{Title: "問業主浴室磁磚"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", home), store.MeetingInput{HeldOn: "2026-11-25", Title: "浴室討論", Body: "決議：浴室改乾濕分離"}, http.StatusCreated, nil)
	var punch store.PunchItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", home), store.PunchItemInput{Location: "主臥浴室", Description: "矽利康不平", Trade: "泥作"}, http.StatusCreated, &punch)
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", punch.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "陳師傅", Trades: []string{"水電"}, Phone: "0922 111 222", Note: "專修浴室漏水"}, http.StatusCreated, nil)

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", home), nil, http.StatusOK, &progress)
	tc.anonymous().do(http.MethodPost, "/api/share/"+progress.Token+"/requests", map[string]any{"location": "客浴", "description": "浴室想加暖風機", "name": "王太太"}, http.StatusCreated, nil)
	tc.acceptCase(home)
	*tc.clock = tc.clock.Add(time.Hour)
	tc.anonymous().do(http.MethodPost, "/api/share/"+progress.Token+"/repairs", map[string]any{"location": "主臥浴室", "description": "天花板又漏水", "name": "王先生"}, http.StatusCreated, nil)

	got := searchSummary(tc.search("浴室 漏水"))
	want := "site_log:王公館:2026-11-20 | repair:王公館:主臥浴室 | crew::陳師傅"
	if got != want {
		t.Fatalf("浴室 漏水 = %s", got)
	}
	got = searchSummary(tc.search("王公館 浴室"))
	want = "site_log:王公館:2026-11-20 | change_order:王公館:#1 浴室防水加強 | todo:王公館:問業主浴室磁磚 | meeting:王公館:浴室討論 | client_request:王公館:客浴 | punch:王公館:主臥浴室 | repair:王公館:主臥浴室"
	if got != want {
		t.Fatalf("王公館 浴室 = %s", got)
	}
	if got := searchSummary(tc.search("王公館")); got != "case:王公館:王公館" {
		t.Fatalf("case name alone should not list every record: %s", got)
	}
	if got := searchSummary(tc.search("彈性水泥")); got != "change_order:王公館:#1 浴室防水加強" {
		t.Fatalf("line item name = %s", got)
	}
	results := tc.search("0912345678")
	if searchSummary(results) != "case:王公館:王公館" || results.Groups[0].Hits[0].Snippet != "0912-345-678" {
		t.Fatalf("phone digits = %+v", results)
	}
	if got := searchSummary(tc.search("100%")); got != "site_log:林辦公室:2026-11-22" {
		t.Fatalf("percent literal = %s", got)
	}
	if got := searchSummary(tc.search("0_")); got != "" {
		t.Fatalf("underscore must not be a wildcard: %s", got)
	}
	results = tc.search("漏水")
	logs := results.Groups[0]
	if logs.Kind != store.SearchSiteLog || len(logs.Hits) != 2 || logs.Hits[0].CaseName != "林辦公室" || logs.Hits[0].Date != "2026-11-21" {
		t.Fatalf("newest log first = %+v", logs)
	}
	if !strings.Contains(logs.Hits[1].Snippet, "主臥浴室漏水") {
		t.Fatalf("snippet = %q", logs.Hits[1].Snippet)
	}
	empty := tc.search("   ")
	if len(empty.Groups) != 0 || len(empty.Terms) != 0 {
		t.Fatalf("blank query = %+v", empty)
	}
	tc.do(http.MethodGet, "/api/search?q="+url.QueryEscape(strings.Repeat("長", 101)), nil, http.StatusBadRequest, nil)

	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", office), nil, http.StatusOK, nil)
	results = tc.search("茶水間")
	if len(results.Groups) != 1 || !results.Groups[0].Hits[0].Archived {
		t.Fatalf("archived cases stay searchable and flagged: %+v", results)
	}
}

func TestSearchFindsMeetingsByWhatTheyAre(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("王宅")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", tc.newCase("舊案")), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), store.MeetingInput{HeldOn: "2026-11-25", Title: "選材", Body: "壁磚用灰色"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2099-12-25", StartsAt: "14:00", Title: "看樣品"}, http.StatusCreated, nil)
	for _, query := range []string{"開會", "會議", "會前", "王宅 會議"} {
		if got := searchSummary(tc.search(query)); got != "meeting:王宅:選材 | agenda:王宅:開會前準備：這次要談的 | appointment:王宅:看樣品" {
			t.Errorf("%s = %s", query, got)
		}
	}
	if got := searchSummary(tc.search("王宅")); got != "case:王宅:王宅" {
		t.Errorf("case name = %s", got)
	}
}

func TestSearchLimitsHitsPerKind(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("大量日誌")
	for day := 1; day <= 21; day++ {
		tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: fmt.Sprintf("2026-11-%02d", day), Summary: "清潔"}, http.StatusCreated, nil)
	}
	results := tc.search("清潔")
	if len(results.Groups) != 1 || len(results.Groups[0].Hits) != 20 || !results.Groups[0].More || results.Groups[0].Hits[0].Title != "2026-11-21" {
		t.Fatalf("limited = %d more=%v", len(results.Groups[0].Hits), results.Groups[0].More)
	}
}

func (tc *testClient) confirmedQuoteVersion(caseID int64, items ...map[string]any) store.Quote {
	tc.t.Helper()
	quote := tc.draftQuoteVersion(caseID, items...)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.anonymous().do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "業主"}, http.StatusOK, nil)
	return quote
}

func (tc *testClient) draftQuoteVersion(caseID int64, items ...map[string]any) store.Quote {
	tc.t.Helper()
	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &quote)
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": items}, http.StatusOK, &quote)
	return quote
}

func detailedItem(trade, name, brandModel, note string) map[string]any {
	line := item(trade, name, "式", 1000, 10000)
	line["brandModel"] = brandModel
	line["note"] = note
	return line
}

func TestSearchFindsQuoteItemsOfLatestAndConfirmedVersions(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("陳宅")
	tc.confirmedQuoteVersion(caseID, detailedItem("木作", "舊版書櫃", "", ""))
	confirmed := tc.confirmedQuoteVersion(caseID, detailedItem("系統櫃", "主臥衣櫃", "EGGER 木紋板", "含抽屜"), detailedItem("油漆", "全室批土", "", "主臥衣櫃後方加強"))
	draft := tc.draftQuoteVersion(caseID, detailedItem("系統櫃", "主臥衣櫃", "EGGER 木紋板", "改無把手"))

	results := tc.search("主臥衣櫃")
	if got := searchSummary(results); got != "quote_item:陳宅:主臥衣櫃 | quote_item:陳宅:主臥衣櫃 | quote_item:陳宅:全室批土" {
		t.Fatalf("主臥衣櫃 = %s", got)
	}
	hits := results.Groups[0].Hits
	if hits[0].ParentID != draft.ID || hits[0].Version != 3 || hits[0].Status != string(store.QuoteDraft) || hits[0].Snippet != "EGGER 木紋板" {
		t.Fatalf("draft hit = %+v", hits[0])
	}
	if hits[1].ParentID != confirmed.ID || hits[1].Version != 2 || hits[1].Status != string(store.QuoteConfirmed) {
		t.Fatalf("confirmed hit = %+v", hits[1])
	}
	if hits[2].Snippet != "主臥衣櫃後方加強" {
		t.Fatalf("note snippet = %q", hits[2].Snippet)
	}
	if got := searchSummary(tc.search("舊版書櫃")); got != "" {
		t.Fatalf("superseded versions are skipped: %s", got)
	}
	if got := searchSummary(tc.search("無把手")); got != "quote_item:陳宅:主臥衣櫃" {
		t.Fatalf("note = %s", got)
	}
	if got := searchSummary(tc.search("陳宅 系統家具")); got != "quote_item:陳宅:主臥衣櫃 | quote_item:陳宅:主臥衣櫃" {
		t.Fatalf("trade synonym = %s", got)
	}
}

func TestSearchFindsSelectionsAndSynonyms(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林公館")
	var selection store.Selection
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Location: "客浴", Item: "壁磚", Spec: "霧面灰 30x60", Note: "瓷磚要防滑"}, http.StatusCreated, &selection)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Item: "窗簾", Spec: "遮光布"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-11-20", Summary: "陽台牆面滲水，待防水"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-11-21", Summary: "冷氣排水管漏水"}, http.StatusCreated, nil)

	results := tc.search("霧面灰")
	if got := searchSummary(results); got != "selection:林公館:客浴 壁磚" {
		t.Fatalf("selection = %s", got)
	}
	hit := results.Groups[0].Hits[0]
	if hit.ID != selection.ID || hit.CaseID != caseID || hit.Status != string(store.SelectionDraft) || hit.Snippet != "霧面灰 30x60" {
		t.Fatalf("selection hit = %+v", hit)
	}
	if got := searchSummary(tc.search("遮光")); got != "selection:林公館:窗簾" {
		t.Fatalf("selection without location = %s", got)
	}

	results = tc.search("磁磚")
	if got := searchSummary(results); got != "selection:林公館:客浴 壁磚" || strings.Join(results.Synonyms, "|") != "瓷磚" {
		t.Fatalf("磁磚 = %s synonyms %v", got, results.Synonyms)
	}
	if results.Groups[0].Hits[0].Snippet != "瓷磚要防滑" {
		t.Fatalf("synonym snippet = %q", results.Groups[0].Hits[0].Snippet)
	}

	results = tc.search("漏水")
	if got := searchSummary(results); got != "site_log:林公館:2026-11-21 | site_log:林公館:2026-11-20" {
		t.Fatalf("漏水 = %s", got)
	}
	if strings.Join(results.Terms, "|") != "漏水" || strings.Join(results.Synonyms, "|") != "滲水|漏雨" {
		t.Fatalf("terms %v synonyms %v", results.Terms, results.Synonyms)
	}
	if got := searchSummary(tc.search("空調 漏水")); got != "site_log:林公館:2026-11-21" {
		t.Fatalf("every term keeps its own synonyms = %s", got)
	}
	results = tc.search("滲水 漏水")
	if strings.Join(results.Synonyms, "|") != "漏雨" {
		t.Fatalf("synonyms already typed are not repeated: %v", results.Synonyms)
	}
	if got := tc.search("窗簾"); len(got.Synonyms) != 0 {
		t.Fatalf("no synonyms = %v", got.Synonyms)
	}
}

func TestSearchFindsExpensesIncludingCrewAliasPayees(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin := tc.newCase("林公館")
	wang := tc.newCase("王公館")
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "王大明", Trades: []string{"水電"}, Aliases: []string{"阿明"}}, http.StatusCreated, nil)
	var deposit store.Expense
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", lin), store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 30000, Note: "進場訂金"}, http.StatusCreated, &deposit)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", lin), store.ExpenseInput{SpentOn: "2026-12-03", Payee: "王大明", Trade: "水電", Amount: 12000}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", wang), store.ExpenseInput{SpentOn: "2026-12-02", Payee: "建材行", Amount: 800, Note: "阿明代買矽利康"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/expenses", wang), store.ExpenseInput{SpentOn: "2026-12-04", Payee: "大同木業", Trade: "木作", Amount: 5000}, http.StatusCreated, nil)

	results := tc.search("阿明")
	if got := searchSummary(results); got != "expense:林公館:王大明 | expense:王公館:建材行 | expense:林公館:阿明 | crew::王大明" {
		t.Fatalf("阿明 = %s", got)
	}
	hit := results.Groups[0].Hits[2]
	if hit.ID != deposit.ID || hit.CaseID != lin || hit.Amount != 30000 || hit.Date != "2026-12-01" || hit.Snippet != "進場訂金" {
		t.Fatalf("expense hit = %+v", hit)
	}
	if got := searchSummary(tc.search("王大明")); got != "expense:林公館:王大明 | expense:林公館:阿明 | crew::王大明" {
		t.Fatalf("contact name finds alias payees = %s", got)
	}
	if got := searchSummary(tc.search("王公館 阿明")); got != "expense:王公館:建材行" {
		t.Fatalf("case name narrows expenses = %s", got)
	}
	if got := searchSummary(tc.search("木作")); got != "expense:王公館:大同木業" {
		t.Fatalf("expense trade = %s", got)
	}
	if got := searchSummary(tc.search("30000")); got != "" {
		t.Fatalf("amounts are shown, not searched = %s", got)
	}
}

func TestSearchMatchesCaseClientFieldsForEveryRecord(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	lin := tc.newCase("林公館")
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", lin), map[string]any{
		"name": "林公館", "clientName": "林小姐", "clientPhone": "0933-222-111", "address": "新北市板橋區文化路 8 號", "notes": "天花要挑高",
	}, http.StatusOK, nil)
	wang := tc.newCase("王公館")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", lin), store.SiteLogInput{LogDate: "2026-11-20", Summary: "客廳天花封板"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", lin), store.SiteLogInput{LogDate: "2026-11-21", Summary: "林小姐來看天花"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", lin), store.SiteLogInput{LogDate: "2026-11-22", Summary: "地板保護"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", wang), store.SiteLogInput{LogDate: "2026-11-23", Summary: "主臥天花封板"}, http.StatusCreated, nil)
	tc.confirmedQuoteVersion(lin, detailedItem("木作", "客廳天花板", "", ""))

	want := "case:林公館:林公館 | site_log:林公館:2026-11-21 | site_log:林公館:2026-11-20 | quote_item:林公館:客廳天花板"
	if got := searchSummary(tc.search("林小姐 天花")); got != want {
		t.Fatalf("林小姐 天花 = %s", got)
	}
	if got := searchSummary(tc.search("板橋 天花")); got != want {
		t.Fatalf("address = %s", got)
	}
	if got := searchSummary(tc.search("0933222111 封板")); got != "site_log:林公館:2026-11-20" {
		t.Fatalf("client phone digits = %s", got)
	}
	if got := searchSummary(tc.search("林小姐")); got != "case:林公館:林公館 | site_log:林公館:2026-11-21" {
		t.Fatalf("case fields alone do not list every record = %s", got)
	}
}

func TestSearchFindsCrewRequestsAppointmentsDepositsAndMeasurements(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 13, 2, 0, 0, 0, time.UTC)
	lin := tc.newCase("林公館")
	wang := tc.newCase("王公館")
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "王大明", Trades: []string{"水電"}, Aliases: []string{"阿明"}}, http.StatusCreated, nil)

	crewLink := tc.crewLink(lin, "水電")
	tc.anonymous().do(http.MethodPost, "/api/share/"+crewLink+"/crew-requests", map[string]any{"name": "阿明", "item": "PVC 管 4 分", "quantity": "20 支"}, http.StatusCreated, nil)
	var requests []store.CrewRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/crew-requests", lin), nil, http.StatusOK, &requests)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/handle", requests[0].ID), map[string]string{"reply": "明天早上送到工地"}, http.StatusOK, nil)

	var appointment store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", lin), store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "14:00", Title: "選磁磚", Place: "冠軍建材台北店", Note: "帶平面圖"}, http.StatusCreated, &appointment)
	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", lin), nil, http.StatusOK, &progress)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/appointments/%d/reply", progress.Token, appointment.ID),
		store.AppointmentReplyInput{Name: "林小姐", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-21", Message: "週日比較方便"}, http.StatusOK, nil)

	deposit := tc.addDeposit(wang, map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-11-20", "note": "裝修保證金"})
	tc.addDeposit(wang, map[string]any{"payee": "阿明", "amount": 5000, "paidOn": "2026-11-22"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/deposits/%d/refund", deposit.ID), map[string]any{"refundedOn": "2026-12-01", "refundedAmount": 30000}, http.StatusOK, nil)

	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", wang), map[string]any{"items": []map[string]any{
		{"name": "主臥", "lengthCm": 420, "widthCm": 360, "note": "含衣櫃"},
		{"name": "客廳", "lengthCm": 600, "widthCm": 450, "note": "窗邊有樑"},
	}}, http.StatusOK, nil)

	results := tc.search("PVC")
	if got := searchSummary(results); got != "crew_request:林公館:PVC 管 4 分 20 支" {
		t.Fatalf("crew request = %s", got)
	}
	hit := results.Groups[0].Hits[0]
	if hit.ID != requests[0].ID || hit.CaseID != lin || hit.Status != string(store.CrewRequestHandled) || hit.Snippet != "明天早上送到工地" || hit.Date != "2026-12-13" {
		t.Fatalf("crew request hit = %+v", hit)
	}
	if got := searchSummary(tc.search("送到工地")); got != "crew_request:林公館:PVC 管 4 分 20 支" {
		t.Fatalf("crew request reply = %s", got)
	}

	results = tc.search("瓷磚")
	if got := searchSummary(results); got != "appointment:林公館:選磁磚" {
		t.Fatalf("appointment by synonym = %s", got)
	}
	hit = results.Groups[0].Hits[0]
	if hit.ID != appointment.ID || hit.Date != "2026-12-20" || hit.Status != string(store.AppointmentReplyReschedule) {
		t.Fatalf("appointment hit = %+v", hit)
	}
	if got := searchSummary(tc.search("冠軍建材")); got != "appointment:林公館:選磁磚" {
		t.Fatalf("appointment place = %s", got)
	}
	if got := searchSummary(tc.search("林公館 週日")); got != "appointment:林公館:選磁磚" {
		t.Fatalf("appointment reply message with case name = %s", got)
	}

	results = tc.search("保證金")
	if got := searchSummary(results); got != "deposit:王公館:管委會" {
		t.Fatalf("deposit note = %s", got)
	}
	hit = results.Groups[0].Hits[0]
	if hit.ID != deposit.ID || hit.Amount != 30000 || hit.Date != "2026-11-20" || hit.Status != "refunded" {
		t.Fatalf("deposit hit = %+v", hit)
	}
	if got := searchSummary(tc.search("王大明")); got != "deposit:王公館:阿明 | crew::王大明" {
		t.Fatalf("deposit payee alias = %s", got)
	}

	results = tc.search("王公館 衣櫃")
	if got := searchSummary(results); got != "measurement:王公館:主臥" || results.Groups[0].Hits[0].Snippet != "含衣櫃" || results.Groups[0].Hits[0].Date != "" {
		t.Fatalf("measurement = %s %+v", got, results.Groups)
	}
	if got := searchSummary(tc.search("客廳")); got != "measurement:王公館:客廳" {
		t.Fatalf("measurement name = %s", got)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", wang), nil, http.StatusOK, nil)
	results = tc.search("窗邊")
	if len(results.Groups) != 1 || !results.Groups[0].Hits[0].Archived {
		t.Fatalf("archived measurements stay searchable and flagged: %+v", results)
	}
}

func TestSearchFindsOutletsAndNeeds(t *testing.T) {
	t.Parallel()
	tc, caseID := newOutletsCase(t)
	outlets := tc.addOutlets(caseID, outletSpec("廚房", "專用迴路", 3, 110, "蒸烤爐"), outletSpec("主臥", "雙插", 2, 60, "床頭"))
	tc.addNeeds(caseID, needInput("廚房", "蒸烤爐要放得下烤盤", store.NeedMust), needInput("主臥", "更衣室", store.NeedWant))
	results := tc.search("蒸烤爐")
	if got := searchSummary(results); got != "need:王宅:蒸烤爐要放得下烤盤 | outlet:王宅:廚房 專用迴路 ×3" {
		t.Fatalf("蒸烤爐 = %s", got)
	}
	if need, outlet := results.Groups[0].Hits[0], results.Groups[1].Hits[0]; need.Snippet != "廚房" || need.Status != string(store.NeedOpen) || need.CaseID != caseID || outlet.Snippet != "蒸烤爐" || outlet.ID != outlets.Outlets[0].ID {
		t.Fatalf("hits = %+v", results.Groups)
	}
	if got := searchSummary(tc.search("王宅 主臥 雙插")); got != "outlet:王宅:主臥 雙插 ×2" {
		t.Fatalf("space and kind = %s", got)
	}
}

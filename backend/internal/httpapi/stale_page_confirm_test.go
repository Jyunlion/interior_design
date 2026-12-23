package httpapi

import (
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type sharedAgreement struct {
	page   string
	path   string
	body   map[string]any
	inPage string
	change func()
}

func (tc *testClient) shownFingerprint(agreement sharedAgreement) string {
	tc.t.Helper()
	_, body := tc.anonymous().fetch("/api/share/" + agreement.page)
	var page map[string]any
	if err := json.Unmarshal(body, &page); err != nil {
		tc.t.Fatalf("read shared page: %v: %s", err, body)
	}
	var shown any = page
	if agreement.inPage != "" {
		for key := range strings.SplitSeq(agreement.inPage, ".") {
			shown = shown.(map[string]any)[key]
		}
		if list, ok := shown.([]any); ok {
			shown = list[0]
		}
	}
	fingerprint, _ := shown.(map[string]any)["fingerprint"].(string)
	if fingerprint == "" {
		tc.t.Fatalf("the page has no fingerprint to send back: %s", body)
	}
	return fingerprint
}

func (tc *testClient) shownPage(token string) string {
	tc.t.Helper()
	return tc.shownFingerprint(sharedAgreement{page: token})
}

func (agreement sharedAgreement) agreeing(seen ...string) map[string]any {
	body := maps.Clone(agreement.body)
	if len(seen) > 0 {
		body["seen"] = seen
	}
	return body
}

func (tc *testClient) editHandoverNote(item store.HandoverItem, note string) {
	tc.t.Helper()
	tc.do(http.MethodPut, fmt.Sprintf("/api/handover-items/%d", item.ID), store.HandoverItemInput{Name: item.Name, Quantity: item.Quantity, Note: note}, http.StatusOK, nil)
}

func (tc *testClient) fixedPunchItem(caseID int64, description string) store.PunchItem {
	tc.t.Helper()
	item := tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: description})
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", item.ID), nil, http.StatusOK, nil)
	return item
}

func sharedAgreements(t *testing.T) map[string]func(*testClient) sharedAgreement {
	signature, _ := signaturePNG(t)
	signed := map[string]any{"name": "王先生", "signature": signature}
	confirm := func(token string, change func()) sharedAgreement {
		return sharedAgreement{page: token, path: "/api/share/" + token + "/confirm", body: signed, change: change}
	}
	visit := store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2027-03-01", EndsOn: "2027-03-03", Note: "先做主臥"}
	reassign := func(tc *testClient, id int64, edit func(*store.CrewAssignmentInput)) func() {
		return func() {
			changed := visit
			edit(&changed)
			tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", id), changed, http.StatusOK, nil)
		}
	}
	later := func(input *store.CrewAssignmentInput) { input.StartsOn, input.EndsOn = "2027-03-08", "2027-03-10" }
	crewLink := func(edit func(*store.CrewAssignmentInput)) func(*testClient) sharedAgreement {
		return func(tc *testClient) sharedAgreement {
			id := tc.assign(tc.newCase("林宅"), visit)
			return confirm(tc.assignmentLink(id), reassign(tc, id, edit))
		}
	}
	return map[string]func(*testClient) sharedAgreement{
		"quote installments": func(tc *testClient) sharedAgreement {
			caseID, quote := tc.sentQuote("林宅")
			tc.quoteAction(quote.ID, "withdraw", http.StatusOK)
			tc.setMilestones(caseID, quote.Total/2, quote.Total-quote.Total/2)
			return confirm(tc.quoteAction(quote.ID, "send", http.StatusOK).ShareToken, func() { tc.setMilestones(caseID, quote.Total) })
		},
		"finish date after a change order": func(tc *testClient) sharedAgreement {
			caseID := tc.newCase("林宅")
			finishOn := func(day string) {
				tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "林宅", "startOn": "2027-01-04", "finishOn": day, "finishChangeReason": "等板材"}, http.StatusOK, nil)
			}
			finishOn("2027-03-01")
			var order store.ChangeOrder
			tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": "加做層板", "extraDays": 5, "items": []map[string]any{item("木作", "層板", "式", 1000, 5000)}}, http.StatusCreated, &order)
			tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
			return confirm(order.ShareToken, func() { finishOn("2027-04-01") })
		},
		"settlement sent again": func(tc *testClient) sharedAgreement {
			caseID, record := tc.pendingSettlementCase()
			return confirm(record.ShareToken, func() {
				tc.approvedChangeOrder(caseID, "追加層板", 1000, 30000)
				var again store.SettlementRecord
				tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &again)
				if again.ShareToken != record.ShareToken {
					tc.t.Fatal("a refreshed settlement no longer keeps its link, so this case needs no guard")
				}
			})
		},
		"handover note": func(tc *testClient) sharedAgreement {
			caseID := tc.newCase("林宅")
			key := tc.handoverItem(caseID, store.HandoverItemInput{Name: "大門鑰匙", Quantity: 3})
			token := tc.handoverLink(caseID)
			tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/handover-items/%d/received", token, key.ID), map[string]bool{"received": true}, http.StatusOK, nil)
			return confirm(token, func() { tc.editHandoverNote(key, "其中一支之後補") })
		},
		"handover tick": func(tc *testClient) sharedAgreement {
			caseID := tc.newCase("林宅")
			key := tc.handoverItem(caseID, store.HandoverItemInput{Name: "大門鑰匙", Quantity: 3})
			token := tc.handoverLink(caseID)
			return sharedAgreement{page: token, path: fmt.Sprintf("/api/share/%s/handover-items/%d/received", token, key.ID), body: map[string]any{"received": true},
				change: func() {
					tc.do(http.MethodPut, fmt.Sprintf("/api/handover-items/%d", key.ID), store.HandoverItemInput{Name: "大門鑰匙", Quantity: 5}, http.StatusOK, nil)
				}}
		},
		"acceptance list": func(tc *testClient) sharedAgreement {
			caseID := tc.newCase("林宅")
			tc.fixedPunchItem(caseID, "插座蓋板鬆動")
			var link shareLinkResponse
			tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
			return confirm(link.Token, func() { tc.fixedPunchItem(caseID, "地板刮傷不處理") })
		},
		"crew visit dates":  crewLink(later),
		"crew visit note":   crewLink(func(input *store.CrewAssignmentInput) { input.Note = "全室都要做" }),
		"crew standards":    crewLink(func(input *store.CrewAssignmentInput) { input.Standards = []string{"插座離地 30 公分"} }),
		"crew agreed price": crewLink(func(input *store.CrewAssignmentInput) { pay := int64(30000); input.AgreedPay = &pay }),
		"crew schedule visit": func(tc *testClient) sharedAgreement {
			id := tc.assign(tc.newCase("林宅"), visit)
			tc.assignmentLink(id)
			token := tc.scheduleLinkFor(tc.newContact(store.CrewContactInput{Name: "阿明"}).ID)
			return sharedAgreement{page: token, path: fmt.Sprintf("/api/share/%s/visits/%d/confirm", token, id), body: map[string]any{"name": "阿明"}, inPage: "schedule.visits", change: reassign(tc, id, later)}
		},
		"crew statement": func(tc *testClient) sharedAgreement {
			caseID := tc.newCase("林宅")
			contact := tc.newContact(store.CrewContactInput{Name: "阿明"})
			pay := func(amount int64) {
				tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Trade: "水電", Payee: "阿明", Amount: amount, Paid: true})
			}
			pay(12000)
			token := tc.statementLinkFor(contact.ID)
			return sharedAgreement{page: token, inPage: "statement", path: "/api/share/" + token + "/statement-reply", body: map[string]any{"name": "阿明", "status": "ok"}, change: func() { pay(8000) }}
		},
		"appointment time": func(tc *testClient) sharedAgreement {
			caseID := tc.newCase("林宅")
			visit := store.AppointmentInput{StartsOn: "2027-03-01", StartsAt: "10:00", Title: "看磁磚"}
			var appointment store.Appointment
			tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), visit, http.StatusCreated, &appointment)
			token := tc.progressToken(caseID)
			return sharedAgreement{page: token, path: fmt.Sprintf("/api/share/%s/appointments/%d/reply", token, appointment.ID), body: map[string]any{"name": "王先生", "status": "ok"}, inPage: "progress.appointments",
				change: func() {
					visit.StartsOn = "2027-03-08"
					tc.do(http.MethodPut, fmt.Sprintf("/api/appointments/%d", appointment.ID), visit, http.StatusOK, nil)
				}}
		},
	}
}

func (tc *testClient) statementLinkFor(contactID int64) string {
	tc.t.Helper()
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", contactID), nil, http.StatusOK, &link)
	return link.Token
}

func (tc *testClient) agreeStatus(agreement sharedAgreement, seen ...string) (int, errorResponse) {
	tc.t.Helper()
	encoded, err := json.Marshal(agreement.agreeing(seen...))
	if err != nil {
		tc.t.Fatal(err)
	}
	response, err := tc.client.Post(tc.server.URL+agreement.path, "application/json", strings.NewReader(string(encoded)))
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	var refused errorResponse
	_ = json.NewDecoder(response.Body).Decode(&refused)
	return response.StatusCode, refused
}

func (tc *testClient) wantRefusedAsChanged(agreement sharedAgreement, seen ...string) {
	tc.t.Helper()
	status, refused := tc.agreeStatus(agreement, seen...)
	if status != http.StatusConflict || refused.Error != "content_changed" || !strings.Contains(refused.Message, "剛更新過") {
		tc.t.Fatalf("agreeing with %q = %d %+v", seen, status, refused)
	}
}

func (tc *testClient) wantAgreed(agreement sharedAgreement, seen ...string) {
	tc.t.Helper()
	if status, refused := tc.agreeStatus(agreement, seen...); status != http.StatusOK && status != http.StatusCreated {
		tc.t.Fatalf("agreeing with %q = %d %+v", seen, status, refused)
	}
}

func TestAPageLoadedBeforeTheDesignerChangedItCannotAgreeToTheNewContent(t *testing.T) {
	t.Parallel()
	for name, share := range sharedAgreements(t) {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc := newTestClient(t)
			tc.login()
			agreement := share(tc)
			client := tc.anonymous()
			shown := client.shownFingerprint(agreement)
			agreement.change()
			client.wantRefusedAsChanged(agreement, shown)
			client.wantRefusedAsChanged(agreement)
			fresh := client.shownFingerprint(agreement)
			if fresh == shown {
				t.Fatal("changed content kept its fingerprint")
			}
			client.wantAgreed(agreement, fresh)
		})
	}
}

func TestAPageFromBeforeFingerprintsStillAgreesWhenNothingChanged(t *testing.T) {
	t.Parallel()
	for name, share := range sharedAgreements(t) {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			tc := newTestClient(t)
			tc.login()
			tc.anonymous().wantAgreed(share(tc))
		})
	}
}

func TestAnEditedMeetingNoteLeavesTheOldPageWithADeadLink(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	input := store.MeetingInput{HeldOn: "2026-12-20", Title: "平面配置", Body: "主臥改兩房"}
	var note store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), input, http.StatusCreated, &note)
	send := func() string {
		tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", note.ID), nil, http.StatusOK, &note)
		return note.ShareToken
	}
	old := send()
	input.Body = "主臥維持一房"
	tc.do(http.MethodPut, fmt.Sprintf("/api/meetings/%d", note.ID), input, http.StatusOK, nil)
	fresh := send()
	client := tc.anonymous()
	var refused errorResponse
	client.do(http.MethodPost, "/api/share/"+old+"/confirm", map[string]string{"name": "王先生"}, http.StatusNotFound, &refused)
	if refused.Message != "這是舊的會議紀錄連結，設計師已更新並重新傳送，請打開 LINE 對話裡最新的會議紀錄連結。" {
		t.Fatalf("message = %q", refused.Message)
	}
	client.do(http.MethodPost, "/api/share/"+fresh+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
}

func TestAcceptingWhileADefectIsReportedShowsItInsteadOfAPlainRefusal(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("林宅")
	tc.fixedPunchItem(caseID, "插座蓋板鬆動")
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	signature, _ := signaturePNG(t)
	agreement := sharedAgreement{page: link.Token, path: "/api/share/" + link.Token + "/confirm", body: map[string]any{"name": "王先生", "signature": signature}}
	client := tc.anonymous()
	shown := client.shownFingerprint(agreement)
	tc.punchItem(caseID, store.PunchItemInput{Location: "主臥", Description: "門關不起來"})
	client.wantRefusedAsChanged(agreement, shown)
	status, refused := client.agreeStatus(agreement, client.shownFingerprint(agreement))
	if status != http.StatusConflict || refused.Error != "wrong_state" {
		t.Fatalf("an open defect still blocks acceptance: %d %+v", status, refused)
	}
}

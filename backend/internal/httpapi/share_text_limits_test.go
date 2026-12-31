package httpapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io/fs"
	"maps"
	"net/http"
	"os"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareWriteRoute struct{ method, path string }

var shareWriteRoutePattern = regexp.MustCompile(`"(POST|PUT|PATCH|DELETE) (/api/share/\{token\}[^"]*)"`)

func productionSources(t *testing.T) string {
	t.Helper()
	sources := os.DirFS(".")
	files, err := fs.Glob(sources, "*.go")
	if err != nil {
		t.Fatal(err)
	}
	var all strings.Builder
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		source, err := fs.ReadFile(sources, file)
		if err != nil {
			t.Fatal(err)
		}
		all.Write(source)
	}
	return all.String()
}

func shareWriteRoutes(t *testing.T) []shareWriteRoute {
	t.Helper()
	routes := []shareWriteRoute{}
	for _, match := range shareWriteRoutePattern.FindAllStringSubmatch(productionSources(t), -1) {
		routes = append(routes, shareWriteRoute{method: match[1], path: match[2]})
	}
	if len(routes) < 10 {
		t.Fatalf("found only %d share write routes", len(routes))
	}
	return routes
}

func confirmableKindCount(t *testing.T) int {
	t.Helper()
	_, body, found := strings.Cut(productionSources(t), "func (a *api) confirmShare(")
	if !found {
		t.Fatal("confirmShare is gone; update this test")
	}
	body, _, _ = strings.Cut(body, "\n}\n")
	return strings.Count(body, "case store.Share")
}

type shareTextForm struct {
	route   string
	confirm store.ShareKind
	token   string
	id      int64
	input   any
	ignored []string
}

var shareWritesWithoutText = []string{
	"POST /api/share/{token}/arrived",
	"POST /api/share/{token}/design-dates-seen",
	"POST /api/share/{token}/changes-seen",
	"POST /api/share/{token}/intake-photos",
	"POST /api/share/{token}/crew-claim-photos",
	"POST /api/share/{token}/crew-issue-photos",
	"POST /api/share/{token}/crew-claims/{id}/withdraw",
	"POST /api/share/{token}/crew-issues/{id}/withdraw",
	"POST /api/share/{token}/defect-reports/{id}/withdraw",
	"POST /api/share/{token}/crew-request-photos",
	"POST /api/share/{token}/crew-photos",
	"POST /api/share/{token}/punch-items/{id}/photos",
	"POST /api/share/{token}/handover-items/{id}/received",
	"POST /api/share/{token}/photo-items/{id}/photos",
	"POST /api/share/{token}/photo-items/{id}/photos/{photoId}/remove",
	"POST /api/share/{token}/done-photos/{photoId}/remove",
	"POST /api/share/{token}/photos",
	"POST /api/share/{token}/transfer-photos",
}

func (tc *testClient) confirmForms() []shareTextForm {
	tc.t.Helper()
	signature, _ := signaturePNG(tc.t)
	form := func(kind store.ShareKind, token string, choices ...int64) shareTextForm {
		return shareTextForm{route: "POST /api/share/{token}/confirm", confirm: kind, token: token, input: confirmRequest{Name: "王小明", Signature: signature, Choices: choices}}
	}
	link := func(path string) string {
		var response shareLinkResponse
		tc.do(http.MethodPost, path, nil, http.StatusOK, &response)
		return response.Token
	}
	_, quote := tc.sentQuote("報價宅")
	order := tc.draftChangeOrder(tc.caseWithConfirmedQuote(100000), "追加層板", 1000, 5000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	handoverCase := tc.newCase("點交宅")
	tc.handoverItem(handoverCase, store.HandoverItemInput{Name: "大門鑰匙", Quantity: 1})
	handover := form(store.ShareHandover, tc.handoverLink(handoverCase))
	var received shareView
	tc.do(http.MethodGet, "/api/share/"+handover.token, nil, http.StatusOK, &received)
	tc.do(http.MethodPost, fmt.Sprintf("/api/share/%s/handover-items/%d/received", handover.token, received.Handover.Items[0].ID), map[string]bool{"received": true}, http.StatusOK, nil)
	caseID := tc.newCase("簽名宅")
	selection := tc.addSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	selections := form(store.ShareSelections, link(fmt.Sprintf("/api/cases/%d/selections-link", caseID)), selection.ID)
	selections.ignored = []string{"signature"}
	answer := selections.input.(confirmRequest)
	answer.Seen = tc.seenSelections(selections.token)
	selections.input = answer
	var meeting store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), store.MeetingInput{HeldOn: "2026-11-25", Title: "第一次會議", Body: "確認動線"}, http.StatusCreated, &meeting)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", meeting.ID), nil, http.StatusOK, &meeting)
	meetingForm := form(store.ShareMeeting, meeting.ShareToken)
	meetingForm.ignored = []string{"signature"}
	crew := form(store.ShareCrew, tc.crewLink(caseID, "水電"))
	crew.ignored = []string{"signature"}
	_, settlement := tc.pendingSettlementCase()
	drawing := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 plan", http.StatusCreated)
	return []shareTextForm{
		form(store.ShareQuote, quote.ShareToken),
		form(store.ShareChangeOrder, order.ShareToken),
		form(store.ShareAcceptance, link(fmt.Sprintf("/api/cases/%d/acceptance-link", tc.newCase("驗收宅")))),
		handover, selections, meetingForm, crew,
		form(store.ShareSettlement, settlement.ShareToken),
		form(store.ShareDrawingApproval, tc.requestDrawingApproval(drawing.ID, http.StatusOK)),
		form(store.ShareDesignAgreement, tc.sentAgreement(caseID, agreementInput()).ShareToken),
		form(store.ShareConstructionContract, tc.sentContract(tc.contractCase("合約業主"), 0).ShareToken),
	}
}

func (tc *testClient) clientForms() []shareTextForm {
	tc.t.Helper()
	order := tc.draftChangeOrder(tc.caseWithConfirmedQuote(100000), "追加層板", 1000, 5000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	caseID := tc.newCase("業主宅")
	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.uploadPhoto(caseID).ID)))
	disliked := tc.sentProposal(caseID, proposalInput(proposalOption("純白", tc.uploadPhoto(caseID).ID)))
	progress := tc.progressToken(caseID)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/move-in", caseID), store.MoveInShownInput{Shown: true}, http.StatusOK, nil)
	var appointment store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "10:00", Title: "丈量"}, http.StatusCreated, &appointment)
	var todo store.Todo
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: "挑磁磚", ForClient: true}, http.StatusCreated, &todo)
	var clientItem store.ClientItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", caseID), store.ClientItemInput{Name: "嵌燈", Quantity: 2, NeedsSize: true}, http.StatusCreated, &clientItem)
	acceptedCase := tc.newCase("已驗收宅")
	tc.acceptCase(acceptedCase)
	accepted := tc.progressToken(acceptedCase)
	toAccept := tc.acceptanceToken(tc.newCase("自己圈要修的宅"))
	tc.do(http.MethodPut, "/api/studio", map[string]any{"name": "林設計", "issuesInvoices": true}, http.StatusOK, nil)
	_, milestones := tc.requestedMilestoneFor("王先生", 60000)
	payment := milestones[0].ShareToken
	_, settlement := tc.pendingSettlementCase()
	var selectionsLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &selectionsLink)
	answered := tc.addSelection(caseID, store.SelectionInput{Item: "地磚", Spec: "霧面灰"})
	tc.confirmSelections(caseID, answered.ID)
	undecided := tc.addSelection(caseID, store.SelectionInput{Item: "壁磚", Spec: "亮面白"})
	discussed := tc.sentProposal(caseID, proposalInput(proposalOption("奶油", tc.uploadPhoto(caseID).ID)))
	needs := tc.sentNeeds(caseID, needInput("客廳", "收納", store.NeedMust))
	outlets := tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, "電視"))
	cabinets := tc.sentCabinets(caseID, cabinetSpec("玄關", "鞋櫃", 120))
	lights := tc.sentLights(caseID, lightSpec("客廳", "嵌燈", 6, 9))
	changeCaseID := tc.newCase("要改的宅")
	doors := tc.sentDoors(caseID, doorSpec("主臥", "房間門", 90))
	doorsToChange := tc.sentDoors(changeCaseID, doorSpec("書房", "推拉門", 120))
	aircons := tc.sentAircons(caseID, airconSpec("主臥", 3600))
	airconsToChange := tc.sentAircons(changeCaseID, airconSpec("書房", 2800))
	lightsToChange := tc.sentLights(changeCaseID, lightSpec("書房", "嵌燈", 2, 12))
	cabinetsToChange := tc.sentCabinets(changeCaseID, cabinetSpec("書房", "書櫃", 180))
	outletsToChange := tc.sentOutlets(changeCaseID, outletSpec("書房", "雙插", 1, 30, "桌燈"))
	needsToChange := tc.sentNeeds(changeCaseID, needInput("書房", "書桌", store.NeedMust))
	return []shareTextForm{
		{route: "POST /api/share/{token}/lights-ask-change", token: lightsToChange, ignored: []string{"seen"},
			input: askLightsChangeRequest{Message: "太暗了", confirmLightsRequest: confirmLightsRequest{Name: "王小明", LightsReply: store.LightsReply{Seen: tc.shareView(lightsToChange).Lights.Seen}}}},
		{route: "POST /api/share/{token}/lights-confirm", token: lights, ignored: []string{"seen"},
			input: confirmLightsRequest{Name: "王小明", LightsReply: store.LightsReply{Seen: tc.shareView(lights).Lights.Seen}}},
		{route: "POST /api/share/{token}/doors-ask-change", token: doorsToChange, ignored: []string{"seen"},
			input: askDoorsChangeRequest{Message: "想往外開", confirmDoorsRequest: confirmDoorsRequest{Name: "王小明", DoorsReply: store.DoorsReply{Seen: tc.shareView(doorsToChange).Doors.Seen}}}},
		{route: "POST /api/share/{token}/doors-confirm", token: doors, ignored: []string{"seen"},
			input: confirmDoorsRequest{Name: "王小明", DoorsReply: store.DoorsReply{Seen: tc.shareView(doors).Doors.Seen}}},
		{route: "POST /api/share/{token}/aircons-ask-change", token: airconsToChange, ignored: []string{"seen"},
			input: askAirconsChangeRequest{Message: "不要對著床吹", confirmAirconsRequest: confirmAirconsRequest{Name: "王小明", AirconsReply: store.AirconsReply{Seen: tc.shareView(airconsToChange).Aircons.Seen}}}},
		{route: "POST /api/share/{token}/aircons-confirm", token: aircons, ignored: []string{"seen"},
			input: confirmAirconsRequest{Name: "王小明", AirconsReply: store.AirconsReply{Seen: tc.shareView(aircons).Aircons.Seen}}},
		{route: "POST /api/share/{token}/cabinets-ask-change", token: cabinetsToChange, ignored: []string{"seen"},
			input: askCabinetsChangeRequest{Message: "太寬了", confirmCabinetsRequest: confirmCabinetsRequest{Name: "王小明", CabinetsReply: store.CabinetsReply{Seen: tc.shareView(cabinetsToChange).Cabinets.Seen}}}},
		{route: "POST /api/share/{token}/outlets-ask-change", token: outletsToChange, ignored: []string{"seen"},
			input: askOutletsChangeRequest{Message: "太寬了", confirmOutletsRequest: confirmOutletsRequest{Name: "王小明", OutletsReply: store.OutletsReply{Seen: tc.shareView(outletsToChange).Outlets.Seen}}}},
		{route: "POST /api/share/{token}/needs-ask-change", token: needsToChange, ignored: []string{"seen"},
			input: askNeedsChangeRequest{Message: "太寬了", confirmNeedsRequest: confirmNeedsRequest{Name: "王小明", NeedsReply: store.NeedsReply{Seen: tc.shareView(needsToChange).Needs.Seen}}}},
		{route: "POST /api/share/{token}/cabinets-confirm", token: cabinets, ignored: []string{"seen"},
			input: confirmCabinetsRequest{Name: "王小明", CabinetsReply: store.CabinetsReply{Seen: tc.shareView(cabinets).Cabinets.Seen}}},
		{route: "POST /api/share/{token}/outlets-confirm", token: outlets, ignored: []string{"seen"},
			input: confirmOutletsRequest{Name: "王小明", OutletsReply: store.OutletsReply{Seen: tc.shareView(outlets).Outlets.Seen}}},
		{route: "POST /api/share/{token}/needs-confirm", token: needs, ignored: []string{"seen"},
			input: confirmNeedsRequest{Name: "王小明", NeedsReply: store.NeedsReply{Seen: tc.shareView(needs).Needs.Seen}}},
		{route: "POST /api/share/{token}/selections/{id}/take-back", token: selectionsLink.Token, id: answered.ID, input: store.SelectionTakeBackInput{Name: "王小明"}},
		{route: "POST /api/share/{token}/selection-opinion", token: selectionsLink.Token, ignored: []string{"seen"},
			input: store.SelectionOpinionInput{Member: "太太", Seen: tc.seenSelection(selectionsLink.Token, undecided.ID), Liked: []int64{undecided.ID}, Comment: "好清"}},
		{route: "POST /api/share/{token}/proposal-opinion", token: discussed.ShareToken, input: store.ProposalOpinionInput{Member: "太太", Liked: []int64{discussed.Options[0].ID}, Comment: "好暖"}},
		{route: "POST /api/share/{token}/reject", token: order.ShareToken, input: rejectRequest{Name: "王小明", Reason: "太貴"}},
		{route: "POST /api/share/{token}/proposal-reply", token: proposal.ShareToken, input: store.ProposalReplyInput{Name: "王小明", OptionID: proposal.Options[0].ID, Comment: "喜歡"}},
		{route: "POST /api/share/{token}/proposal-reply", token: disliked.ShareToken, input: store.ProposalReplyInput{Name: "王小明", AsksChange: true, Comment: "太深"}},
		{route: "POST /api/share/{token}/appointments/{id}/reply", token: progress, id: appointment.ID,
			input: store.AppointmentReplyInput{Name: "王小明", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-22", StartsAt: "14:00", Message: "下午比較方便"}},
		{route: "POST /api/share/{token}/requests", token: progress, input: store.ClientRequestInput{Name: "王小明", Location: "主臥", Description: "想加插座"}},
		{route: "POST /api/share/{token}/requests", token: tc.requestDrawingApproval(tc.plan(caseID, map[string]string{"title": "平面圖", "category": "drawing"}).ID, http.StatusOK),
			input: store.ClientRequestInput{Name: "王小明", Description: "插座夠嗎"}, ignored: []string{"location"}},
		{route: "POST /api/share/{token}/requests", token: settlement.ShareToken, input: store.ClientRequestInput{Name: "王小明", Description: "金額好像多算了"}, ignored: []string{"location"}},
		{route: "POST /api/share/{token}/requests", token: tc.sentMeeting(caseID, "第一次會議").ShareToken, input: store.ClientRequestInput{Name: "王小明", Description: "櫃子到頂嗎"}, ignored: []string{"location"}},
		{route: "POST /api/share/{token}/requests", token: selectionsLink.Token, input: store.ClientRequestInput{Name: "王小明", Description: "會不會滑", SelectionID: undecided.ID}, ignored: []string{"location"}},
		{route: "POST /api/share/{token}/todos/{id}/done", token: progress, id: todo.ID, input: store.ClientTodoDoneInput{Name: "王小明", Reply: "選好了"}},
		{route: "POST /api/share/{token}/move-in-arrangements", token: progress, input: store.ArrangementDoneInput{Key: "gas", Done: true, MovingOn: "2027-03-17"}},
		{route: "POST /api/share/{token}/client-items/{id}/status", token: progress, id: clientItem.ID, input: store.ClientItemStatusInput{Status: store.ClientItemBought}},
		{route: "POST /api/share/{token}/client-items/{id}/size", token: progress, id: clientItem.ID, ignored: []string{"plan", "voltage"},
			input: store.ClientItemSizeReplyInput{ClientItemSpec: store.ClientItemSpec{Plan: store.ClientItemKeep, BrandModel: "國際牌 NR-D611", WidthMm: 685, Voltage: store.ClientItemVoltage110}}},
		{route: "POST /api/share/{token}/repairs", token: accepted, input: store.RepairInput{Name: "王小明", Location: "客浴", Description: "漏水"}},
		{route: "POST /api/share/{token}/defect-reports", token: toAccept, input: store.DefectReportInput{Key: "k1", Name: "王小明", Location: "客浴", Description: "矽利康沒打好"}},
		{route: "POST /api/share/{token}/feedback", token: accepted, input: store.ClientFeedbackInput{Rating: 5, Comment: "很好", DisplayName: "王小姐"}},
		{route: "POST /api/share/{token}/transfer", token: payment, input: store.TransferReportInput{Amount: 60000, TransferredOn: "2026-12-01", AccountLast5: "12345", Note: "用太太的帳戶匯"}},
		{route: "PUT /api/share/{token}/invoice-info", token: payment, ignored: []string{"carrier"},
			input: store.InvoiceInfoInput{BuyerType: store.InvoiceBuyerCompany, BuyerName: "木與光股份有限公司", TaxID: "22099131"}},
		{route: "PUT /api/share/{token}/intake", token: tc.newIntake("", "").Token, input: intakeAnswers()},
	}
}

func (tc *testClient) waitingDrawing(caseID int64, crewToken string) (string, store.CaseDocument) {
	tc.t.Helper()
	first := tc.uploadDocument(caseID, map[string]string{"title": "磁磚計畫", "category": "drawing"}, "application/pdf", "%PDF-1.4 v1", http.StatusCreated)
	*tc.clock = tc.clock.Add(time.Minute)
	tc.anonymous().shareView(crewToken)
	*tc.clock = tc.clock.Add(time.Minute)
	return crewToken, tc.uploadDocument(caseID, map[string]string{"groupId": strconv.FormatInt(first.GroupID, 10), "note": "改尺寸"}, "application/pdf", "%PDF-1.4 v2", http.StatusCreated)
}

func (tc *testClient) crewForms() []shareTextForm {
	tc.t.Helper()
	caseID := tc.newCase("師傅宅")
	client := tc.anonymous()
	crew := func(trade string) string {
		return tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-06", AgreedPay: agreedPay(30000)}))
	}
	daily := func(trade string) int64 {
		return tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-06", DayRate: agreedPay(2500)})
	}
	contact := tc.newContact(store.CrewContactInput{Name: "阿明"})
	schedule := tc.scheduleLinkFor(contact.ID)
	visit := daily("泥作")
	tc.assignmentLink(visit)
	var statement shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", contact.ID), nil, http.StatusOK, &statement)

	tc.confirmedQuoteVersion(caseID, item("燈具", "嵌燈", "盞", 1000, 500), item("燈具", "吊燈", "盞", 1000, 900))
	leftover := crew("燈具")
	unfinished := client.shareView(leftover).Crew.Work.Items[0].Key
	client.do(http.MethodPost, "/api/share/"+leftover+"/done", store.CrewDoneInput{Name: "阿明", UnfinishedItemKeys: []string{unfinished}}, http.StatusOK, nil)
	remaining := client.shareView(leftover).Crew.Unfinished[0].Key

	rework := tc.assign(caseID, store.CrewAssignmentInput{Trade: "油漆", CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-01"})
	reworkToken := tc.assignmentLink(rework)
	client.do(http.MethodPost, "/api/share/"+reworkToken+"/done", store.CrewDoneInput{Name: "阿明"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", rework), store.CrewReworkInput{Note: "補漆"}, http.StatusOK, nil)
	punch := tc.punchItem(caseID, store.PunchItemInput{Description: "牆面刮傷", Trade: "批土"})
	covered := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "冷氣", CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-06"}, "冷媒管走向")
	revisedToken, revised := tc.waitingDrawing(caseID, crew("磁磚"))
	priced := tc.askPrices(caseID, "水電", []int64{contact.ID}, priceLine("插座", "個", 1000)).Quotes[0].ShareToken
	price := unitPrices(true, 500)
	price.Seen, price.ValidUntil, price.Remark = []string{client.shareView(priced).Fingerprint}, "2027-06-30", "不含開關面板"
	ordered := func(trade string) (string, int64) {
		id := tc.assign(caseID, store.CrewAssignmentInput{Trade: trade, CrewName: "阿明", StartsOn: "2026-11-30", EndsOn: "2026-12-06"})
		return tc.assignmentLink(id), tc.saveWorkOrder(id, workOrder(30000), http.StatusOK).WorkOrders[0].ID
	}
	toConfirm, confirmedID := ordered("防水")
	toQuestion, questionedID := ordered("泥作打底")
	standIn := standInFixture{tc: tc, caseID: caseID, visitID: tc.newVisit(caseID, store.CrewAssignmentInput{Trade: "門窗", StartsOn: "2026-12-09"})}
	takenOver := tc.siteToTakeOver()
	leaving := tc.siteToLeave()
	return []shareTextForm{
		{route: "POST /api/share/{token}/crew-ask", token: standIn.ask(contact)[0].ShareToken, input: store.VisitAnswerInput{Answer: store.VisitAskOtherDates, StartsOn: "2026-12-14", Note: "早上九點到"}},
		{route: "POST /api/share/{token}/work-orders/{id}/confirm", token: toConfirm, id: confirmedID, input: workOrderConfirmRequest{Name: "阿明"}},
		{route: "POST /api/share/{token}/work-orders/{id}/object", token: toQuestion, id: questionedID, input: store.CrewWorkOrderObjectionInput{Name: "阿明", Reason: "少算一間"}},
		{route: "POST /api/share/{token}/drawing-views", token: revisedToken, input: store.DrawingViewInput{Name: "阿明", DocumentID: revised.ID}},
		{route: "POST /api/share/{token}/crew-price", token: priced, input: price},
		{route: "POST /api/share/{token}/crew-claims", token: crew("拆除"), input: store.CrewClaimInput{Name: "阿明", Amount: 3000, Description: "追加清運"}},
		{route: "POST /api/share/{token}/crew-issues", token: crew("水電"), input: store.CrewIssueInput{Name: "阿明", Description: "管線漏水"}},
		{route: "POST /api/share/{token}/take-over", token: takenOver.token, ignored: []string{"seen"}, input: takenOver.problem("板縫裂開")},
		{route: "POST /api/share/{token}/leave", token: leaving.token, ignored: []string{"seen"}, input: leaving.left(false)},
		{route: "POST /api/share/{token}/crew-requests", token: crew("木作"), input: store.CrewRequestInput{Name: "阿明", Item: "角料", Quantity: "20 支", NeededOn: "2026-12-05"}},
		{route: "POST /api/share/{token}/done", token: tc.assignmentLink(covered.ID), input: store.CrewDoneInput{Name: "阿明", Note: "已試機", HandoffNote: "排水在左側", PhotosMissingReason: "已經封板"}},
		{route: "POST /api/share/{token}/reschedule", token: crew("鐵件"), input: store.CrewRescheduleInput{Name: "阿明", StartsOn: "2026-12-10", EndsOn: "2026-12-12", Reason: "料還沒到"}},
		{route: "POST /api/share/{token}/leftover-done", token: leftover, input: store.CrewLeftoverInput{Name: "阿明", Note: "已補裝", ItemKeys: []string{remaining}}},
		{route: "POST /api/share/{token}/rework-done", token: reworkToken, input: store.CrewReworkDoneInput{Name: "阿明", Note: "已補漆"}},
		{route: "POST /api/share/{token}/pay-ack", token: crew("玻璃"), input: store.CrewPayAckInput{Name: "阿明", Amount: 30000}},
		{route: "POST /api/share/{token}/labor-days", token: tc.assignmentLink(daily("粗清")), input: store.CrewLaborReportInput{Name: "阿明", WorkOn: "2026-12-01", Workers: 1, Note: "半天"}},
		{route: "POST /api/share/{token}/punch-items/{id}/fix", token: tc.dispatchPunch(caseID, "批土").Token, id: punch.ID, input: store.PunchFixInput{Name: "阿明", Note: "已補土"}},
		{route: "POST /api/share/{token}/insurance", token: schedule, input: store.CrewInsuranceInput{ExpiresOn: "2027-05-01", Note: "富邦產險"}},
		{route: "POST /api/share/{token}/visits/{id}/confirm", token: schedule, id: visit, input: confirmRequest{Name: "阿明"}, ignored: []string{"signature"}},
		{route: "POST /api/share/{token}/visits/{id}/labor", token: schedule, id: visit, input: store.CrewScheduleLaborInput{Name: "阿明", Workers: 1}},
		{route: "POST /api/share/{token}/visits/{id}/leave", token: schedule, id: visit, ignored: []string{"seen"}, input: leaving.left(true)},
		{route: "POST /api/share/{token}/statement-reply", token: statement.Token, input: statementReply(store.CrewStatementQuestion, "少一筆", "阿明")},
	}
}

func stringFields(prefix string, value map[string]any) []string {
	fields := []string{}
	for key, child := range value {
		switch typed := child.(type) {
		case string:
			fields = append(fields, prefix+key)
		case map[string]any:
			fields = append(fields, stringFields(prefix+key+".", typed)...)
		}
	}
	slices.Sort(fields)
	return fields
}

func withField(value map[string]any, field, text string) map[string]any {
	changed := maps.Clone(value)
	head, rest, nested := strings.Cut(field, ".")
	if nested {
		child, _ := value[head].(map[string]any)
		changed[head] = withField(child, rest, text)
		return changed
	}
	changed[head] = text
	return changed
}

func (form shareTextForm) body(t *testing.T) map[string]any {
	t.Helper()
	encoded, err := json.Marshal(form.input)
	if err != nil {
		t.Fatal(err)
	}
	decoder := json.NewDecoder(bytes.NewReader(encoded))
	decoder.UseNumber()
	body := map[string]any{}
	if err := decoder.Decode(&body); err != nil {
		t.Fatal(err)
	}
	return body
}

type shareTextSender struct {
	client *testClient
	sent   int
}

func (s *shareTextSender) send(t *testing.T, form shareTextForm, body map[string]any) (int, string) {
	t.Helper()
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	method, path, _ := strings.Cut(form.route, " ")
	path = strings.NewReplacer("{token}", form.token, "{id}", fmt.Sprint(form.id)).Replace(path)
	request, err := http.NewRequest(method, s.client.server.URL+path, bytes.NewReader(encoded))
	if err != nil {
		t.Fatal(err)
	}
	s.sent++
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Forwarded-For", fmt.Sprintf("203.0.113.%d", s.sent%250+1))
	response, err := s.client.client.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	var refusal errorResponse
	if err := json.NewDecoder(response.Body).Decode(&refusal); err != nil {
		t.Fatal(err)
	}
	return response.StatusCode, refusal.Message
}

func (s *shareTextSender) checkForm(t *testing.T, form shareTextForm) {
	t.Helper()
	const beyondEveryLimit, longestName = 2001, 40
	valid := form.body(t)
	for _, field := range stringFields("", valid) {
		if slices.Contains(form.ignored, field) {
			continue
		}
		status, message := s.send(t, form, withField(valid, field, strings.Repeat("長", beyondEveryLimit)))
		if status != http.StatusBadRequest || message == "" || message == "資料格式錯誤" {
			t.Errorf("%s %d characters: status %d, message %q; want 400 with its own message", field, beyondEveryLimit, status, message)
		}
	}
	for _, field := range []string{"name", "contactName"} {
		if _, named := valid[field]; !named {
			continue
		}
		status, message := s.send(t, form, withField(valid, field, strings.Repeat("名", longestName+1)))
		if status != http.StatusBadRequest || !strings.Contains(message, "40 字") {
			t.Errorf("%s of %d characters: status %d, message %q", field, longestName+1, status, message)
		}
		valid = withField(valid, field, strings.Repeat("名", longestName))
	}
	if status, message := s.send(t, form, valid); status != http.StatusOK && status != http.StatusCreated {
		t.Errorf("the same form within the limits: status %d, message %q", status, message)
	}
}

func TestEveryShareWriteLimitsNamesAndFreeText(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	forms := slices.Concat(tc.confirmForms(), tc.clientForms(), tc.crewForms())
	covered := map[string]bool{}
	confirms := map[store.ShareKind]bool{}
	for _, form := range forms {
		covered[form.route] = true
		if form.confirm != "" {
			confirms[form.confirm] = true
		}
	}
	for _, route := range shareWriteRoutes(t) {
		name := route.method + " " + route.path
		if covered[name] == slices.Contains(shareWritesWithoutText, name) {
			t.Errorf("%s must be listed exactly once: as a form with its text fields, or in shareWritesWithoutText", name)
		}
	}
	if want := confirmableKindCount(t); len(confirms) != want {
		t.Errorf("confirm forms cover %d link kinds, confirmShare handles %d", len(confirms), want)
	}
	sender := &shareTextSender{client: tc.anonymous()}
	for _, form := range forms {
		name := strings.TrimPrefix(form.route, "POST /api/share/{token}/")
		if form.confirm != "" {
			name += " " + string(form.confirm)
		}
		t.Run(name, func(t *testing.T) { sender.checkForm(t, form) })
	}
}

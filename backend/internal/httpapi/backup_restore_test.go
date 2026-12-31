package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"slices"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/drawingreview"
	"github.com/Jyunlion/interior_design/backend/internal/store"
	"github.com/Jyunlion/interior_design/backend/internal/storetest"
)

func (tc *testClient) rawExport() map[string]any {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + "/api/export")
	if err != nil {
		tc.t.Fatal(err)
	}
	defer func() { _ = response.Body.Close() }()
	raw, _ := io.ReadAll(response.Body)
	if response.StatusCode != http.StatusOK {
		tc.t.Fatalf("export status %d: %s", response.StatusCode, raw)
	}
	var export map[string]any
	if err := json.Unmarshal(raw, &export); err != nil {
		tc.t.Fatal(err)
	}
	return export
}

func backupTablesOf(t *testing.T, export map[string]any) map[string]json.RawMessage {
	t.Helper()
	encoded, err := json.Marshal(export["tables"])
	if err != nil {
		t.Fatal(err)
	}
	var tables map[string]json.RawMessage
	if err := json.Unmarshal(encoded, &tables); err != nil {
		t.Fatal(err)
	}
	return tables
}

func withoutExportTimes(export map[string]any) map[string]any {
	delete(export, "exportedAt")
	cases, _ := export["cases"].([]any)
	for _, one := range cases {
		if fields, ok := one.(map[string]any); ok {
			delete(fields, "exportedAt")
		}
	}
	return export
}

func differingSections(before, after map[string]any) []string {
	var differing []string
	for key, value := range before {
		if key == "tables" {
			continue
		}
		if !reflect.DeepEqual(value, after[key]) {
			differing = append(differing, key)
		}
	}
	beforeTables, _ := before["tables"].(map[string]any)
	afterTables, _ := after["tables"].(map[string]any)
	for name, rows := range beforeTables {
		if !reflect.DeepEqual(rows, afterTables[name]) {
			differing = append(differing, "tables."+name)
		}
	}
	if len(before) != len(after) || len(beforeTables) != len(afterTables) {
		differing = append(differing, "section count")
	}
	sort.Strings(differing)
	return differing
}

func seedEveryBackupTable(tc *testClient) {
	tc.t.Helper()
	tc.rawExport()
	tc.do(http.MethodPut, "/api/studio", store.Studio{Name: "木與光設計", Phone: "02-1234-5678", BankName: "台灣銀行", BankAccount: "123456789"}, http.StatusOK, nil)
	tc.uploadLogo("image/png", logoPNG(tc.t, 40, 20, true), http.StatusOK)
	tc.do(http.MethodPost, "/api/cases", map[string]any{"name": "大樓案", "offWeekdays": []int{0, 6}, "workOnHolidays": true, "extraOffDates": []string{"2027-01-05"}, "workHours": "平日 08:30–17:30"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/catalog", store.CatalogInput{Trade: "油漆", Name: "乳膠漆", Unit: "坪", UnitPrice: 1200, UnitCost: 800}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/catalog/price-adjust", store.CatalogPriceAdjustInput{Trades: []string{"油漆"}, Mode: "amount", Value: 50, IncludeCost: true, KeepPrice: true}, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/materials", store.MaterialInput{Trade: "泥作", Name: "地磚", Spec: "霧面灰 60x60", Vendor: "大同建材", VendorContact: "02-2222-3333", Price: 1800, Unit: "坪", Note: "交期兩週", PhotoIDs: []int64{uploadedPhotoID(tc, "/api/material-photos")}}, http.StatusCreated, nil)
	tc.addInspirations(store.InspirationBatchInput{PhotoIDs: []int64{tc.uploadInspiration("backup")}, Room: "living", Styles: []string{"japanese", "cream"}, Note: "電視牆收邊", Source: "設計雜誌"})
	tc.do(http.MethodPost, "/api/quote-bundles", store.QuoteBundleInput{Name: "浴室翻新", Items: bathroomItems()}, http.StatusCreated, nil)
	tc.do(http.MethodPut, "/api/photo-lists", photoListsRequest{Lists: []store.PhotoListInput{{Trade: "鋁窗", Names: []string{"窗框防水"}}}}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/work-standards", workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: "鋁窗", Lines: []string{"窗框四周打滿水泥砂漿"}}}}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/care-guides", map[string]any{"guides": []map[string]any{{"trade": "冷氣", "tips": []string{"濾網每月清洗"}}}}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/todo-templates", map[string]any{"templates": []map[string]any{{"name": "驗收前", "forClient": true, "items": []string{"確認驗收時間"}}}}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/cash-balance", map[string]any{"amount": 200000}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/year-goal", map[string]any{"amount": 1200000}, http.StatusOK, nil)
	rent := tc.addStudioCost(store.StudioCostInput{Name: "房租", Amount: 35000, Day: 5, EveryMonths: 1, FromMonth: "2026-11"})
	tc.payStudioCost(rent, "2026-11", 30000)
	tc.do(http.MethodPost, "/api/site-log-phrases", map[string]any{"trade": "木作", "phrase": "門片安裝完成"}, http.StatusCreated, nil)
	var contact store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "阿明", Phone: "0911000111", Trades: []string{"水電"}, Aliases: []string{"水電阿明"}}, http.StatusCreated, &contact)
	tc.do(http.MethodPost, "/api/crew-name-dismissals", store.CrewNameDismissalInput{Name: "大同建材"}, http.StatusNoContent, nil)
	tc.do(http.MethodPut, "/api/task-snoozes", store.TaskSnoozeInput{TaskKey: "billing", Fingerprint: "可以請款 1 期|林宅", Until: tc.clock.In(domain.Taipei).AddDate(0, 0, 3).Format(time.DateOnly)}, http.StatusNoContent, nil)
	var statementLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", contact.ID), nil, http.StatusOK, &statementLink)
	tc.anonymous().do(http.MethodGet, "/api/share/"+statementLink.Token, nil, http.StatusOK, nil)
	var scheduleLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contact.ID), nil, http.StatusOK, &scheduleLink)
	tc.anonymous().do(http.MethodGet, "/api/share/"+scheduleLink.Token, nil, http.StatusOK, nil)
	tc.anonymous().do(http.MethodPost, "/api/share/"+scheduleLink.Token+"/insurance", store.CrewInsuranceInput{ExpiresOn: "2027-06-30", Note: "國泰產險"}, http.StatusOK, nil)
	tc.anonymous().do(http.MethodPost, "/api/share/"+statementLink.Token+"/statement-reply", store.CrewStatementReplyInput{Status: store.CrewStatementQuestion, Note: "尾款金額不對", Name: "阿明"}, http.StatusCreated, nil)
	tc.calendarFeedToken(http.MethodPost)
	intake := tc.newIntake("王小姐", "朋友介紹")
	var intakePhoto map[string]int64
	tc.anonymous().uploadPhotoTo("/api/share/"+intake.Token+"/intake-photos", http.StatusCreated, &intakePhoto)
	intakeReference := uploadedPhotoID(tc.anonymous(), "/api/share/"+intake.Token+"/intake-photos")
	tc.anonymous().do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswersWithReference(intakePhoto["id"], intakeReference), http.StatusOK, nil)

	pausedIntake := tc.newIntake("張先生", "")
	tc.pause(fmt.Sprintf("/api/client-intakes/%d", pausedIntake.ID), "預算差太多", http.StatusNoContent)
	tc.pause(fmt.Sprintf("/api/cases/%d", tc.newCase("張宅")), "改找統包", http.StatusNoContent)

	client := tc.anonymous()
	caseID := tc.newCase("林宅")
	price := tc.askPrices(caseID, "水電", []int64{contact.ID}, priceLine("插座", "個", 12000)).Quotes[0]
	tc.replyPrice(price.ShareToken, unitPrices(true, 450), http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-price-quotes/%d/use", price.ID), store.CrewPriceUseInput{Revision: 1, Used: true}, http.StatusOK, nil)
	tc.borrow(store.BorrowedSamplesInput{BorrowedPlaceInput: store.BorrowedPlaceInput{Vendor: "冠軍建材", ReturnOn: "2026-12-15", CaseID: caseID}, Samples: []store.BorrowedPieceInput{{Name: "灰色霧面磚", PhotoID: uploadedPhotoID(tc, "/api/borrowed-sample-photos")}}})
	tc.reportProblem(map[string]string{"page": "/money", "note": "看不懂毛利"}, http.StatusCreated)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "林宅", "finishOn": "2027-01-31"}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d", caseID), map[string]any{"name": "林宅", "finishOn": "2027-02-15", "finishChangeReason": "追加工程"}, http.StatusOK, nil)
	crewToken := tc.crewLink(caseID, "水電")
	tc.standInFor(tc.newCase("找替手的案子"), contact)
	var springNotice store.StopNotice
	tc.do(http.MethodPost, "/api/stop-notices", store.StopNoticeInput{Title: "春節停工公告", StartsOn: "2027-02-05", EndsOn: "2027-02-14", Message: "期間暫停施工", CaseIDs: []int64{caseID}}, http.StatusCreated, &springNotice)
	tc.do(http.MethodPost, fmt.Sprintf("/api/stop-notices/%d/sent", springNotice.ID), store.StopNoticeSentInput{CaseID: caseID}, http.StatusOK, nil)
	var away store.AwayPeriod
	tc.do(http.MethodPost, "/api/away-periods", store.AwayPeriodInput{StartsOn: "2027-03-02", EndsOn: "2027-03-04", Note: "回老家"}, http.StatusCreated, &away)
	tc.do(http.MethodPost, fmt.Sprintf("/api/away-periods/%d/sent", away.ID), store.AwaySentInput{Person: fmt.Sprintf("case:%d", caseID)}, http.StatusOK, nil)
	tc.confirmedQuoteVersion(caseID,
		costedItem("水電", "總開關箱", "組", 1000, "", ""),
		costedItem("水電", "浴室插座", "組", 2000, "", ""),
	)
	milestones := tc.setMilestones(caseID, 30000, 30000)
	tc.approvedChangeOrder(caseID, "加做書櫃", 1000, 12000)
	wrong := tc.recordPayment(milestones[0].ID, 3000, "2026-12-01", "R-000")
	tc.do(http.MethodPost, fmt.Sprintf("/api/payment-records/%d/delete", wrong.Payments[0].ID), store.PaymentRecordDeleteInput{Reason: "金額打錯"}, http.StatusOK, nil)
	paid := tc.recordPayment(milestones[0].ID, 30000, "2026-12-01", "R-001")
	tc.setInvoiceNotNeeded(paid.Payments[0], true)
	second := tc.requestPayment(milestones[1].ID)
	transferPath := "/api/share/" + second.ShareToken + "/transfer"
	var transferView shareView
	client.do(http.MethodPost, transferPath, transferInput(10000, tc.clock.In(domain.Taipei).Format(time.DateOnly), "12345"), http.StatusCreated, &transferView)
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/record", transferView.Payment.TransferReports[0].ID),
		store.PaymentInput{PaidAmount: 10000, PaidOn: tc.clock.In(domain.Taipei).Format(time.DateOnly), Method: store.PaymentMethodTransfer, AccountLast5: "12345"}, http.StatusOK, nil)
	screenshot := transferInput(5000, tc.clock.In(domain.Taipei).Format(time.DateOnly), "")
	screenshot.PhotoIDs = []int64{uploadedPhotoID(client, "/api/share/"+second.ShareToken+"/transfer-photos")}
	client.do(http.MethodPost, transferPath, screenshot, http.StatusCreated, nil)
	tc.remindPayment(second.ID, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), map[string]any{"name": "設計費", "amount": 30000}, http.StatusCreated, nil)

	var crewView shareView
	client.do(http.MethodGet, "/api/share/"+crewToken, nil, http.StatusOK, &crewView)
	items := crewView.Crew.Work.Items
	handoffPhoto := uploadedPhotoID(client, "/api/share/"+crewToken+"/crew-photos")
	client.do(http.MethodPost, "/api/share/"+crewToken+"/done", map[string]any{"name": "阿明", "unfinishedItemKeys": []string{items[1].Key}, "handoffNote": "冷熱水管走天花", "handoffPhotoIds": []int64{handoffPhoto}}, http.StatusOK, &crewView)
	*tc.clock = tc.clock.Add(time.Hour)
	client.do(http.MethodPost, "/api/share/"+crewToken+"/leftover-done", map[string]any{"name": "阿明", "itemKeys": []string{crewView.Crew.Unfinished[0].Key}}, http.StatusOK, nil)
	materialPhoto := uploadedPhotoID(client, "/api/share/"+crewToken+"/crew-request-photos")
	var requestView shareView
	client.do(http.MethodPost, "/api/share/"+crewToken+"/crew-requests", store.CrewRequestInput{Name: "阿明", Item: "PVC 管", Quantity: "20 支", PhotoIDs: []int64{materialPhoto}}, http.StatusCreated, &requestView)
	client.do(http.MethodPost, "/api/share/"+crewToken+"/crew-requests", store.CrewRequestInput{Name: "阿明", Item: "需要先清場"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/handle", requestView.Crew.Requests[0].ID), store.CrewRequestHandleInput{Reply: "明天早上送到"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/line-sent", requestView.Crew.Requests[0].ID), nil, http.StatusOK, nil)
	waterproof := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "防水", CrewName: "阿防", StartsOn: "2027-01-10", EndsOn: "2027-01-11", Standards: []string{"防水做兩底三度"}}, "防水層與轉角", "試水水位", "管線根部與地排")
	waterproofToken := tc.assignmentLink(waterproof.ID)
	uploadedPhotoID(client, fmt.Sprintf("/api/share/%s/photo-items/%d/photos", waterproofToken, waterproof.PhotoItems[0].ID))
	tc.do(http.MethodPut, fmt.Sprintf("/api/photo-items/%d/waived", waterproof.PhotoItems[2].ID), store.CrewPhotoItemWaivedInput{Waived: true}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+waterproofToken+"/confirm", map[string]string{"name": "阿防"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+waterproofToken+"/done", store.CrewDoneInput{Name: "阿防", PhotosMissingReason: "已經貼磚"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/photos-needed", waterproof.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/construction-finished", tc.newCase("收尾案")), store.ConstructionFinishedInput{Finished: true}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/payment-outlook", caseID), store.PaymentOutlookInput{Hidden: true}, http.StatusOK, nil)
	removedVisit := tc.assignWithPhotos(caseID, store.CrewAssignmentInput{Trade: "空調", CrewName: "阿涼", StartsOn: "2027-01-12", EndsOn: "2027-01-12"}, "冷媒管走向")
	tc.do(http.MethodPost, fmt.Sprintf("/api/photo-items/%d/photos", removedVisit.PhotoItems[0].ID), store.CrewPhotoItemPhotosInput{PhotoIDs: []int64{tc.uploadPhoto(caseID).ID}}, http.StatusOK, nil)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/schedule/%d", removedVisit.ID), nil, http.StatusNoContent, nil)
	issuePhoto := uploadedPhotoID(client, "/api/share/"+crewToken+"/crew-issue-photos")
	var issueView shareView
	client.do(http.MethodPost, "/api/share/"+crewToken+"/crew-issues", store.CrewIssueInput{Name: "阿明", Description: "浴室牆內漏水", Waiting: true, PhotoIDs: []int64{issuePhoto}}, http.StatusCreated, &issueView)
	for _, action := range []string{"todo", "change-order", "line-sent"} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/crew-issues/%d/%s", issueView.Crew.Issues[0].ID, action), nil, http.StatusOK, nil)
	}
	tc.do(http.MethodPut, "/api/take-over-checks", workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: "油漆", Lines: []string{"板縫"}}}}, http.StatusOK, nil)
	taken := tc.siteToTakeOver()
	client.do(http.MethodPost, "/api/share/"+taken.token+"/take-over", taken.problem("轉角撞凹"), http.StatusOK, nil)
	taken.askForFix(tc, taken.before)
	tc.do(http.MethodPut, "/api/leave-checks", workStandardsRequest{Lists: store.DefaultLeaveChecks}, http.StatusOK, nil)
	leaving := tc.siteToLeave()
	client.do(http.MethodPost, "/api/share/"+leaving.token+"/leave", leaving.left(true), http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/leave-check", leaving.caseID), nil, http.StatusNoContent, nil)
	claimPhoto := uploadedPhotoID(client, "/api/share/"+crewToken+"/crew-claim-photos")
	var claimView shareView
	client.do(http.MethodPost, "/api/share/"+crewToken+"/crew-claims", store.CrewClaimInput{Name: "阿明", Amount: 36000, Description: "配管第一期", PhotoIDs: []int64{claimPhoto}}, http.StatusCreated, &claimView)
	client.do(http.MethodPost, "/api/share/"+crewToken+"/crew-claims", store.CrewClaimInput{Name: "阿明", Amount: 800, Description: "材料代墊"}, http.StatusCreated, &claimView)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", claimView.Crew.Claims[1].ID), store.CrewClaimRecordInput{Amount: 35000, SpentOn: "2026-12-01"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/return", claimView.Crew.Claims[0].ID), store.CrewClaimReturnInput{Reason: "已含在第一期"}, http.StatusOK, nil)
	returnedClaimID := claimView.Crew.Claims[0].ID
	client.do(http.MethodPost, "/api/share/"+crewToken+"/crew-claims", store.CrewClaimInput{Name: "阿明", Amount: 600, Description: "材料代墊（扣掉後）", ResubmittedFrom: &returnedClaimID}, http.StatusCreated, nil)

	photo := tc.uploadPhoto(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-01", Summary: "水電配管完成", PhotoIDs: []int64{photo.ID}}, http.StatusCreated, nil)
	floorPlan := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing", "trades": "水電"}, "application/pdf", "%PDF-1.4 plan", http.StatusCreated)
	floorPlanToken := tc.requestDrawingApproval(floorPlan.ID, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/approval/reminded", floorPlan.ID), nil, http.StatusOK, nil)
	drawingSignature, _ := signaturePNG(tc.t)
	tc.anonymous().do(http.MethodPost, "/api/share/"+floorPlanToken+"/confirm", map[string]string{"name": "王太太", "signature": drawingSignature}, http.StatusOK, nil)
	if _, err := tc.store.SaveDrawingReview(tc.t.Context(), floorPlan.ID, "收納", "claude-opus-5-6", drawingreview.Review{Summary: "兩房平面圖", Items: []drawingreview.Item{
		{Audience: drawingreview.AudienceSelf, Kind: drawingreview.KindImprove, Area: "玄關", Title: "玄關加一座鞋櫃", Reason: "圖上沒有鞋櫃"},
	}}); err != nil {
		tc.t.Fatalf("save drawing review: %v", err)
	}
	var planReviews caseDrawingReviews
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/drawing-reviews", caseID), nil, http.StatusOK, &planReviews)
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/review/todos", floorPlan.ID), store.DrawingReviewTodosInput{ItemIDs: []int64{planReviews.Reviews[0].Items[0].ID}}, http.StatusOK, nil)
	secondPlan := tc.uploadDocument(caseID, map[string]string{"groupId": fmt.Sprint(floorPlan.GroupID), "note": "插座右移", "revisionTrades": "水電"}, "application/pdf", "%PDF-1.4 plan v2", http.StatusCreated)
	electrician := tc.assign(caseID, store.CrewAssignmentInput{Trade: "水電", CrewName: "阿明", StartsOn: "2027-01-15", EndsOn: "2027-01-16"})
	client.do(http.MethodPost, "/api/share/"+tc.assignmentLink(electrician)+"/drawing-views", store.DrawingViewInput{Name: "阿明", DocumentID: secondPlan.ID}, http.StatusOK, nil)
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "燈飾店", Amount: 6000, Paid: true})
	tc.withKey(formKey("e")).addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 20000, ExpectedPayOn: "2026-12-10"})
	signedPay := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "阿明", Trade: "水電", Amount: 21000, Paid: true, PaidOn: "2026-12-01"})
	nothingHeld := int64(0)
	receipt := tc.makeLaborReceipt(store.LaborReceiptInput{Name: "陳大明", Lines: []store.LaborReceiptLine{{ExpenseID: signedPay.ID, Amount: 21000, Work: "林宅 水電"}}, Withholding: &nothingHeld})
	tc.do(http.MethodPost, fmt.Sprintf("/api/labor-receipts/%d/returned", receipt.Receipt.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d/bank-account", contact.ID), store.CrewBankAccount{BankCode: "822", BankName: "中國信託", AccountNo: "123456789012", Holder: "王小明"}, http.StatusOK, nil)
	tc.startPayouts(tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "這次要付的師傅", Trade: "木作", Amount: 7000}))
	untold := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "付了還沒通知的師傅", Trade: "木作", Amount: 3000})
	tc.do(http.MethodPost, "/api/expenses/paid", store.MarkExpensesPaidInput{IDs: []int64{untold.ID}}, http.StatusOK, nil)
	tiles := tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-12-01", Payee: "大同磁磚", Amount: 12000})
	tilesBilled := int64(13500)
	tc.saveVendorCheck(store.VendorCheckInput{Vendor: "大同磁磚", Month: "2026-12", Total: &tilesBilled, Lines: []store.VendorCheckLineInput{{ExpenseID: tiles.ID, Ticked: true, VendorAmount: &tilesBilled}}})
	var schedule []store.CrewAssignment
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/schedule", caseID), nil, http.StatusOK, &schedule)
	for _, entry := range schedule {
		if entry.Handoff != nil {
			tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/handoff-hidden", entry.ID), store.CrewHandoffHiddenInput{Hidden: true}, http.StatusOK, nil)
			tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/crew-memo", entry.ID), store.CrewMemoInput{Memo: "收邊細、會準時"}, http.StatusOK, nil)
			tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", entry.ID), store.CrewReworkInput{Note: "門檻收邊再補", PhotoIDs: []int64{tc.uploadPhoto(caseID).ID}}, http.StatusOK, nil)
			client.do(http.MethodPost, "/api/share/"+crewToken+"/rework-done", store.CrewReworkDoneInput{Name: "阿明", Note: "已補好"}, http.StatusOK, nil)
			tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/done-confirmed", entry.ID), store.CrewDoneConfirmInput{Confirmed: true}, http.StatusOK, nil)
		}
	}
	agreed := schedule[0].CrewAssignmentInput
	agreed.AgreedPay = canaryAmount("65000")
	agreed.SundayWork = true
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", schedule[0].ID), agreed, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+crewToken+"/pay-ack", store.CrewPayAckInput{Name: "阿明", Amount: 65000}, http.StatusOK, nil)
	ordered := tc.saveWorkOrder(schedule[0].ID, workOrder(65000), http.StatusOK)
	client.answerWorkOrder(crewToken, ordered.WorkOrders[0].ID, "confirm", map[string]string{"name": "阿明"}, http.StatusOK)
	dayLabor := tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿土", StartsOn: "2026-11-28", DayRate: canaryAmount("2500")})
	client.do(http.MethodPost, "/api/share/"+tc.assignmentLink(dayLabor)+"/labor-days", store.CrewLaborReportInput{Name: "阿土", WorkOn: "2026-12-01", Workers: 2, Note: "貼磚"}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/labor-days/2026-12-01", dayLabor), store.CrewLaborDayInput{Workers: 3}, http.StatusOK, nil)
	tc.addDeposit(caseID, map[string]any{"payee": "管委會", "amount": 30000, "paidOn": "2026-11-20", "expectedRefundOn": "2027-03-31", "note": "裝修保證金"})
	withheld := tc.addDeposit(caseID, map[string]any{"payee": "房東", "amount": 20000, "paidOn": "2026-11-20", "note": "房東押金"})
	tc.do(http.MethodPost, fmt.Sprintf("/api/deposits/%d/refund", withheld.ID), map[string]any{"refundedOn": "2026-11-30", "refundedAmount": 18000}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/deposits/%d/expense", withheld.ID), store.ExpenseInput{SpentOn: "2026-11-30", Payee: "房東", Trade: "其他", Amount: 2000, Note: "押金被扣（房東押金）", Paid: true, PaidOn: "2026-11-30"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Location: "客浴", Item: "地磚", Spec: "霧面灰", Trade: "泥作"}, http.StatusCreated, nil)
	tc.recordQuick(caseID, store.QuickRecordInput{Key: quickKey, Todo: &store.TodoInput{Title: "問磁磚樣品"}}, http.StatusOK)
	tc.seedAnsweredSelections(caseID)
	var punch store.PunchItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/punch-items", caseID), store.PunchItemInput{Description: "門關不緊"}, http.StatusCreated, &punch)
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", punch.ID), nil, http.StatusOK, nil)
	tile := tc.punchItem(caseID, store.PunchItemInput{Location: "客浴", Description: "磁磚空心", Trade: "泥作"})
	tc.recordQuick(caseID, store.QuickRecordInput{Key: "checked-room-key", PunchRoom: &store.PunchRoomInput{Room: "主臥", Clear: true}}, http.StatusOK)
	punchDispatch := tc.dispatchPunch(caseID, "泥作")
	var fixPhoto map[string]int64
	client.uploadPhotoTo(fmt.Sprintf("/api/share/%s/punch-items/%d/photos", punchDispatch.Token, tile.ID), http.StatusCreated, &fixPhoto)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/punch-items/%d/fix", punchDispatch.Token, tile.ID), store.PunchFixInput{Name: "阿泥", Note: "重新貼好", PhotoIDs: []int64{fixPhoto["id"]}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", tile.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/before-after", caseID), store.BeforeAfterPairInput{Space: "客浴", BeforePhotoID: photo.ID, AfterPhotoID: fixPhoto["id"]}, http.StatusCreated, nil)
	bathSpot := tc.addSpotPhoto(caseID, store.SpotPhotoInput{Name: "客浴角落", TakenOn: "2026-11-02"})
	tc.addSpotPhoto(caseID, store.SpotPhotoInput{SpotID: bathSpot, Name: "客浴角落", TakenOn: "2026-12-01"})
	choices := tc.weekly(caseID).Photos
	sameAngle := choices[slices.IndexFunc(choices, func(choice store.WeeklyPhotoChoice) bool { return choice.BeforePhotoID != 0 })]
	tc.sendWeekly(caseID, store.WeeklyReportInput{Words: "浴室的顏色出來了", Photos: []store.WeeklyReportPhotoInput{{PhotoID: sameAngle.PhotoID, BeforePhotoID: sameAngle.BeforePhotoID, Caption: "客浴"}}}, http.StatusOK)
	tc.measurePhoto(caseID, "backup", store.PhotoDimensionsInput{PhotoID: tc.uploadPhoto(caseID).ID, Space: "主臥", MeasurePhoto: true, Lines: []store.DimensionLine{dimension("a", "樑下", 236)}}, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/photo-spots/%d/before-after", bathSpot), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: "確認磁磚色號", DueOn: "2026-12-20"}, http.StatusCreated, nil)
	var appointment store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "14:00", Title: "選材", Place: "建材行"}, http.StatusCreated, &appointment)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), map[string]any{"heldOn": "2026-12-01", "title": "廚房討論", "body": "改 L 型"}, http.StatusCreated, nil)
	tc.addAgendaLine(caseID, "沙發要不要換")
	tc.answerAgenda(caseID, "沙發要不要換", store.AgendaTalked, "換布沙發")
	tc.meetingFromAgenda(caseID)
	kept := tc.addAgendaLine(caseID, "窗簾").Lines
	tc.saveAgendaLine(caseID, store.AgendaLineInput{Key: agendaLine(tc.t, kept, "窗簾").Key, Title: "窗簾", Move: store.AgendaMoveFirst})
	tc.addAgendaLine(caseID, "地毯")
	tc.pickAgenda(caseID, false, "地毯")
	tc.startMeeting(caseID)
	tc.selectionInPerson(tc.addSelection(caseID, store.SelectionInput{Location: "玄關", Item: "地磚", Spec: "六角磚"}).ID, true, http.StatusOK)
	tc.addFirstMeetingQuestion("有沒有神明桌")
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "household", Picked: []string{"adults:2"}, Note: "老大國小"})
	tc.saveBelongings(caseID, store.Belongings{"shoes": 26}, http.StatusOK)
	tc.applyFirstMeeting(caseID, store.FirstMeetingApplyInput{})
	agreement := tc.sentAgreement(caseID, agreementInput())
	tc.anonymous().do(http.MethodPost, "/api/share/"+agreement.ShareToken+"/requests", map[string]string{"description": "可以分四期付嗎？", "name": "王太太"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/design-agreements/%d/reminded", agreement.ID), nil, http.StatusOK, nil)
	tc.signAgreement(agreement.ShareToken, http.StatusOK)
	contract := tc.sentContract(tc.contractCase("曾先生"), 0)
	tc.contractAction(contract.ID, "reminded", http.StatusOK)
	tc.signAgreement(contract.ShareToken, http.StatusOK)
	tc.sentEstimate(caseID, estimateInput(manualLine("水電", 310_000, 400_000)))
	tc.seedConfirmedNeeds(caseID)
	tc.seedConfirmedOutlets(caseID)
	client.shareView(tc.assignmentLink(electrician))
	tc.markShareSent(tc.addOutlets(caseID, outletSpec("陽台", "雙插", 1, 110, "洗衣機")).ShareToken)
	client.shareView(tc.assignmentLink(electrician))
	tc.addOutlets(caseID, outletSpec("陽台", "單插", 1, 110, "烘衣機"))
	client.shareView(waterproofToken)
	tc.creditedDraft("折抵備份", creditPercent(50), 200000)
	tc.quoteWithOutlets(tc.newCase("插座報價"), 12, 9)
	tc.seedConfirmedCabinets(caseID)
	tc.savePlanImage(secondPlan.ID, 1, "image/png", planPNG, http.StatusOK)
	tc.pin(secondPlan, at(store.PlanOutlet, tc.outlets(caseID).Outlets[0].ID), http.StatusCreated)
	tc.pin(secondPlan, at(store.PlanCabinet, tc.cabinets(caseID).Cabinets[0].ID), http.StatusCreated)
	tc.pin(secondPlan, note("這面牆不能打"), http.StatusCreated)
	tc.savePlanImage(secondPlan.ID, 2, "image/png", planPNG+"2", http.StatusOK)
	tc.seedConfirmedLights(caseID)
	tc.addLights(caseID, lightSpec("陽台", "壁燈", 1, 8))
	tc.editQuote(tc.newQuote(tc.newCase("燈具報價")).ID, 0, map[string]any{"items": []map[string]any{lightItem("嵌燈 9W", 12)}})
	tc.seedConfirmedDoors(caseID)
	tc.linkNeed(tc.needNamed(caseID, "洗碗機").ID, tc.thingNamed(caseID, store.LandingCabinet, tc.cabinets(caseID).Cabinets[0].Name), http.StatusOK)
	tc.addDoors(caseID, doorSpec("儲藏室", "隱藏門", 75))
	tc.editQuote(tc.newQuote(tc.newCase("門片報價")).ID, 0, map[string]any{"items": []map[string]any{doorItem("房間門", 4)}})
	tc.seedConfirmedAircons(caseID)
	tc.addAircons(caseID, airconSpec("書房", 2800))
	tc.editQuote(tc.newQuote(tc.newCase("冷氣報價")).ID, 0, map[string]any{"items": []map[string]any{airconItem("壁掛式 3.6 kW", 4)}})
	tc.askCabinetsChange(tc.cabinets(caseID).ShareToken, "電視櫃太長", store.CabinetsReply{}, http.StatusOK)
	tc.addCabinets(caseID, cabinetSpec("書房", "書櫃", 180))
	tc.editQuote(tc.newQuote(tc.newCase("櫃體報價")).ID, 0, map[string]any{"items": []map[string]any{cabinetItem("系統櫃 高櫃", 8, 240)}})
	tc.saveSurfaces(caseID, http.StatusOK, surfaceOf("主臥", store.SurfaceWall, store.SurfaceFinishSpec{SelectionID: tc.addSelection(caseID, store.SelectionInput{Location: "主臥", Item: "牆面漆", Spec: "雲霧白"}).ID, WastePercent: 10}, store.SurfaceFinishSpec{Part: "衣櫃後面", WidthCm: 240, HeightCm: 240, Skipped: true}))
	tc.editQuote(tc.newQuote(tc.newCase("面材報價")).ID, 0, map[string]any{"items": []map[string]any{surfaceItem("主臥 牆面漆（牆面）", 5400, 178513)}})
	tc.saveFirstMeetingPhotos(caseID, store.FirstMeetingPhotosInput{Photos: []store.FirstMeetingPhoto{{InspirationID: tc.listInspirations()[0].ID, Reaction: store.ProposalLiked}}})
	proposal := tc.sentProposal(caseID, proposalInput(proposalOption("木質", tc.proposalItemsFromInspirations(caseID, tc.listInspirations()[0].ID)[0].PhotoID)))
	tc.proposalAction(proposal.ID, "reminded", http.StatusOK)
	client.do(http.MethodPost, "/api/share/"+proposal.ShareToken+"/proposal-opinion", store.ProposalOpinionInput{Member: "先生", Liked: []int64{proposal.Options[0].ID}, Comment: "木頭多一點",
		Reactions: []store.ProposalReactionInput{{ItemID: proposal.Options[0].Sections[0].Items[0].ID, Reaction: store.ProposalDisliked}}}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+proposal.ShareToken+"/proposal-reply", store.ProposalReplyInput{Name: "王太太", OptionID: proposal.Options[0].ID, Comment: "喜歡深一點",
		Reactions: []store.ProposalReactionInput{{ItemID: proposal.Options[0].Sections[0].Items[0].ID, Reaction: store.ProposalLiked}}}, http.StatusOK, nil)
	tc.selectionsFromProposal(proposal.ID, http.StatusOK, store.ProposalSelectionItemInput{ItemID: proposal.Options[0].Sections[0].Items[0].ID, Name: "木地板"})
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/warranty-items", caseID), map[string]any{"items": []map[string]any{{"trade": "浴室防水", "months": 60, "note": ""}}}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), map[string]any{"items": []map[string]any{{"name": "主臥", "lengthCm": 420, "widthCm": 360, "heightCm": 280, "note": "含衣櫃", "openings": []map[string]any{{"kind": "door", "widthCm": 90, "heightCm": 210, "count": 1}}}}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/line-imports", caseID), map[string]string{"text": crewExport}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/line-days/2026-11-30/digest", caseID), nil, http.StatusOK, nil)
	if err := tc.store.RecordLineDigestFailure(tc.t.Context(), caseID, "2026-11-29"); err != nil {
		tc.t.Fatal(err)
	}

	var progress shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &progress)
	tc.seedChangedDesignStep(caseID, progress.Token)
	client.do(http.MethodPost, "/api/share/"+progress.Token+"/requests", map[string]any{"location": "客浴", "description": "想加暖風機", "name": "王太太"}, http.StatusCreated, nil)
	var clientTodo store.Todo
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: "請挑選浴室磁磚花色", ForClient: true}, http.StatusCreated, &clientTodo)
	tilePhoto := uploadedPhotoID(client, "/api/share/"+progress.Token+"/photos")
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/todos/%d/done", progress.Token, clientTodo.ID), store.ClientTodoDoneInput{Name: "王太太", Reply: "選 B 款", PhotoIDs: []int64{tilePhoto}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/ack", clientTodo.ID), store.TodoAckInput{Note: "B 款下週叫貨"}, http.StatusOK, nil)
	var lights store.ClientItem
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", caseID), store.ClientItemInput{Name: "嵌燈", Quantity: 12, SpecNote: "開孔 9.5 cm", NeededBy: "2026-12-20", Trade: "水電"}, http.StatusCreated, &lights)
	var tileOrder store.MaterialOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", caseID), store.MaterialOrderInput{Item: "霧面灰地磚", Vendor: "大同建材", Note: "40 箱", Trade: "泥作", OrderedOn: "2026-12-01", ExpectedOn: "2026-12-10"}, http.StatusCreated, &tileOrder)
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/arrived", tileOrder.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/material-orders/%d/expense", tileOrder.ID), store.ExpenseInput{SpentOn: "2026-12-10", Payee: "大同建材", Trade: "泥作", Amount: 18500, Note: "霧面灰地磚（40 箱）"}, http.StatusCreated, nil)
	fridge := tc.askedSizes(caseID, "冰箱")[0]
	label := uploadedPhotoID(client, "/api/share/"+progress.Token+"/photos")
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/size", progress.Token, fridge.ID),
		store.ClientItemSizeReplyInput{ClientItemSpec: fridgeSpec(), PhotoIDs: []int64{label}}, http.StatusOK, nil)
	tc.markSizesUsed(caseID, true, http.StatusOK, store.SeenClientItemSize{ID: fridge.ID, Seen: 1})
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/status", progress.Token, lights.ID), store.ClientItemStatusInput{Status: store.ClientItemBought}, http.StatusOK, nil)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/appointments/%d/reply", progress.Token, appointment.ID),
		store.AppointmentReplyInput{Name: "王太太", Status: store.AppointmentReplyReschedule, StartsOn: "2026-12-21", StartsAt: "10:00", Message: "週日比較方便"}, http.StatusOK, nil)
	var acceptance shareLinkResponse
	tc.sayWorkIsDone(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &acceptance)
	signature, _ := signaturePNG(tc.t)
	client.do(http.MethodPost, "/api/share/"+acceptance.Token+"/defect-reports", store.DefectReportInput{Name: "業主", Location: "客浴", Description: "矽利康沒打好"}, http.StatusCreated, nil)
	tc.declineReports(caseID, "這是還沒撕的保護膜")
	client.do(http.MethodPost, "/api/share/"+acceptance.Token+"/confirm", map[string]string{"name": "業主", "signature": signature}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance/cancel", caseID), store.CancelAcceptanceInput{Reason: "簽錯人"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &acceptance)
	client.do(http.MethodPost, "/api/share/"+acceptance.Token+"/confirm", map[string]string{"name": "業主", "signature": signature}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/feedback-reminded", caseID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/warranty-checkin-sent", tc.caseWarrantyEndingOn("保固將到期", "2025-12-15", 12)), nil, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+progress.Token+"/feedback", store.ClientFeedbackInput{Rating: 5, Comment: "很滿意", DisplayName: "王小姐", ConsentPhotos: true}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+progress.Token+"/repairs", map[string]any{"location": "主臥浴室", "description": "天花板漏水", "name": "王先生"}, http.StatusCreated, nil)
	keyPhoto := tc.uploadPhoto(caseID)
	handoverKey := tc.handoverItem(caseID, store.HandoverItemInput{Name: "大門鑰匙", Quantity: 3, Note: "含磁扣", PhotoID: &keyPhoto.ID})
	handoverToken := tc.handoverLink(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-reminded", caseID), nil, http.StatusOK, nil)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/handover-items/%d/received", handoverToken, handoverKey.ID), map[string]bool{"received": true}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+handoverToken+"/confirm", map[string]string{"name": "王小姐", "signature": signature}, http.StatusOK, nil)
	var pendingSettlement store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement?leaveOutReported=true", caseID), nil, http.StatusOK, &pendingSettlement)
	tc.remindSettlement(pendingSettlement.ID, http.StatusOK)
	_, _, settlementToken := tc.confirmedSettlementWithRequests()
	client.do(http.MethodPost, "/api/share/"+settlementToken+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+settlementToken+"/transfer", transferInput(180000, tc.clock.In(domain.Taipei).Format(time.DateOnly), ""), http.StatusCreated, nil)

	ceiling := item("木作", "平釘天花板", "坪", 30000, 3800)
	ceiling["space"] = "主臥"
	ceiling["usualPrice"], ceiling["unitCost"], ceiling["usualCost"] = 9999, 2345, 2600
	areaSource := tc.confirmedQuoteVersion(tc.caseWithArea("舊案 30 坪", 30), ceiling)
	if copied := tc.copiedQuote(tc.caseWithArea("新案 20 坪", 20), areaSource.ID); copied.AreaCheck == nil {
		tc.t.Fatal("seed needs a quote with an area check")
	}

	portfolioCase := tc.newCase("作品來源")
	work := tc.newWork(portfolioCase, workInput("北歐小宅", tc.logDecodablePhoto(portfolioCase, "2026-11-20")))
	tc.publishWork(work.ID, store.PortfolioAgreementInput{AgreedBy: "業主", AgreedOn: "2026-11-21", AgreedHow: "line"}, http.StatusOK)
	tc.do(http.MethodPost, "/api/portfolio/sends", store.PortfolioSendInput{Label: "看作品的新客"}, http.StatusOK, nil)

	overpaid := tc.overpaidCase()
	firstRefund := tc.recordRefund(overpaid, store.ClientRefundInput{RefundedOn: tc.clock.In(domain.Taipei).Format(time.DateOnly), Amount: 3000, Method: store.PaymentMethodTransfer, Note: "退溢收", AccountLast5: "12345"}, http.StatusCreated)
	tc.do(http.MethodPatch, fmt.Sprintf("/api/refunds/%d", firstRefund.ID), store.ClientRefundInvoiceInput{CreditNoteNo: "CN-0001", OriginalInvoiceNo: "ab12345678"}, http.StatusOK, nil)
	wrongRefund := tc.recordRefund(overpaid, store.ClientRefundInput{RefundedOn: tc.clock.In(domain.Taipei).Format(time.DateOnly), Amount: 1000, Method: store.PaymentMethodTransfer, AccountLast5: "54321"}, http.StatusCreated)
	tc.do(http.MethodPatch, fmt.Sprintf("/api/refunds/%d", wrongRefund.ID), store.ClientRefundInvoiceInput{CreditNoteNo: "CN-0002", OriginalInvoiceNo: "CD-87654321"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/refunds/%d/delete", wrongRefund.ID), store.ClientRefundDeleteInput{Reason: "記重複"}, http.StatusNoContent, nil)

	archived := tc.caseWithConfirmedQuote(50000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", archived), nil, http.StatusOK, nil)
	tc.remindAcceptance(archived, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", archived), nil, http.StatusOK, nil)

	cleaning := tc.assign(caseID, store.CrewAssignmentInput{Trade: "清潔", CrewName: "阿潔", StartsOn: "2027-03-01"})
	tc.do(http.MethodPost, "/api/phone-agreements", store.PhoneAgreementInput{PhoneAgreementPlace: store.PhoneAgreementPlace{VisitID: cleaning}, Kind: store.AgreedPrice, Text: "窗戶外側加 1500"}, http.StatusCreated, nil)
	cleaningKey := tc.registerKey(caseID, domain.KeyDoor, 2, domain.KeyHolder{Kind: domain.KeyWithCrew, Name: "阿潔"})
	tc.prepareKeys(caseID, domain.KeyHolder{Kind: domain.KeyWithCrew, Name: "阿潔"}, keyWithLee, http.StatusCreated, cleaningKey.ID)
	tc.do(http.MethodPost, "/api/crew-dates-told", store.CrewDatesToldInput{Visits: []store.CrewDatesTold{{ID: cleaning, StartsOn: "2027-03-01"}}}, http.StatusOK, nil)
	var plan store.CrewShiftPlan
	shift := fmt.Sprintf("/api/schedule/%d/shift", cleaning)
	tc.do(http.MethodGet, shift+"?startsOn=2027-03-02&endsOn=2027-03-02", nil, http.StatusOK, &plan)
	tc.do(http.MethodPost, shift, store.CrewShiftInput{StartsOn: "2027-03-02", EndsOn: "2027-03-02", Version: plan.Version}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", cleaning), store.CrewAssignmentInput{Trade: "清潔", CrewName: "阿潔", StartsOn: "2027-03-03"}, http.StatusOK, nil)
}

func TestBackupRestoresIntoEmptyDatabaseAndExportsIdentically(t *testing.T) {
	t.Parallel()
	blobsDir := t.TempDir()
	blobs := newStubbornBlobs(t, blobsDir)
	source := newLineTestClientWithStore(t, storetest.OpenWithPhotos(t, blobs), &fakeSummarizer{})
	source.login()
	seedEveryBackupTable(source)
	leaveFileDeletionsWaiting(source, blobs)
	first := source.rawExport()

	tables := backupTablesOf(t, first)
	var empty []string
	for name, rows := range tables {
		if string(rows) == "[]" {
			empty = append(empty, name)
		}
	}
	sort.Strings(empty)
	if len(empty) > 0 {
		t.Fatalf("seed data must cover every backed-up table; empty: %v", empty)
	}
	if !anyRowHas(t, tables["case_appointments"], "reply_at") {
		t.Fatal("seed data must include a client reply to an appointment")
	}
	if !anyRowHas(t, tables["payment_transfer_reports"], "photo_id") || !anyRowHas(t, tables["photos"], "transfer_milestone_id") {
		t.Fatal("seed data must include a transfer report with a screenshot")
	}
	if !anyRowHas(t, tables["case_deposits"], "expense_id") || !anyRowHas(t, tables["payment_transfer_reports"], "batch_id") {
		t.Fatal("seed data must include a deposit deduction expense and a settlement transfer batch")
	}
	if !anyRowHas(t, tables["crew_claims"], "expense_id") || !anyRowHas(t, tables["photos"], "crew_claim_id") {
		t.Fatal("seed data must include a crew claim recorded as an expense with its receipt photo")
	}
	if !anyRowHas(t, tables["crew_claims"], "resubmitted_from") {
		t.Fatal("seed data must include a resubmitted crew claim")
	}
	if !anyRowHas(t, tables["crew_assignments"], "agreed_pay") || !anyRowHas(t, tables["case_expenses"], "expected_pay_on") {
		t.Fatal("seed data must include a crew agreed pay and an unpaid expense with an expected pay date")
	}
	if !anyRowHas(t, tables["crew_visit_asks"], "answered_at") || !anyRowHas(t, tables["crew_stand_ins"], "before_visit") {
		t.Fatal("seed data must include a stand-in chosen from an answered question")
	}
	if !anyRowContains(t, tables["crew_price_quotes"], "crew_name", "阿明") || !anyRowHas(t, tables["crew_price_quotes"], "submitted_at") {
		t.Fatal("seed data must include a crew price that the designer used")
	}
	if !anyRowContains(t, tables["crew_work_orders"], "confirmed_by", "阿明") || !strings.Contains(string(tables["crew_work_orders"]), "配管配線") {
		t.Fatal("seed data must include a work order the crew confirmed")
	}
	if !anyRowHas(t, tables["meeting_agenda_lines"], "settled_at") || !anyRowIsTrue(t, tables["meeting_agenda_lines"], "dropped") || !anyRowIsTrue(t, tables["meeting_agenda_lines"], "picked") || !anyRowContains(t, tables["meeting_agenda_lines"], "decision", "換布沙發") {
		t.Fatal("seed data must include an agenda line written into the minutes and a dropped one")
	}
	if !anyRowContains(t, tables["first_meeting_answers"], "note", "老大國小") || !anyRowContains(t, tables["first_meeting_questions"], "text", "有沒有神明桌") || !anyRowHas(t, tables["cases"], "first_meeting_done_at") {
		t.Fatal("seed data must include an answer and an own question of a first meeting")
	}
	if !anyRowContains(t, tables["case_belongings"], "amounts", `{"shoes":26}`) || !anyRowContains(t, tables["case_cabinets"], "holds", "shoes") {
		t.Fatal("seed data must include what a family owns and a cabinet with its use")
	}
	if !anyRowHas(t, tables["crew_assignments"], "day_rate") || !anyRowHas(t, tables["crew_labor_days"], "corrected_at") {
		t.Fatal("seed data must include a day-rate crew schedule with a corrected labor day")
	}
	if !anyRowIsTrue(t, tables["cases"], "payment_outlook_hidden") {
		t.Error("restored backup lost the hidden payment outlook")
	}
	if !anyRowIsTrue(t, tables["cases"], "work_on_holidays") || !anyRowContains(t, tables["cases"], "extra_off_dates", "2027-01-05") || !anyRowContains(t, tables["cases"], "work_hours", "平日 08:30–17:30") {
		t.Fatal("seed data must include a case work calendar")
	}
	if !anyRowIsTrue(t, tables["crew_assignments"], "sunday_work") {
		t.Fatal("seed data must include a crew schedule that works on Sundays")
	}
	if !anyRowHas(t, tables["crew_assignments"], "pay_acked_at") || !anyRowHas(t, tables["crew_assignments"], "pay_acked_amount") {
		t.Fatal("seed data must include a crew pay acknowledgment")
	}
	if !anyRowIsTrue(t, tables["crew_issues"], "waiting") || !anyRowHas(t, tables["crew_issues"], "todo_id") || !anyRowHas(t, tables["crew_issues"], "change_order_id") || !anyRowHas(t, tables["photos"], "crew_issue_id") {
		t.Fatal("seed data must include a crew site issue with a photo turned into a todo and a change order")
	}
	if !anyRowHas(t, tables["photos"], "crew_photo_item_id") || !anyRowHas(t, tables["crew_photo_items"], "waived_at") || !anyRowContains(t, tables["crew_photo_items"], "kept_trade", "空調") ||
		!anyRowContains(t, tables["crew_assignments"], "photo_missing_reason", "已經貼磚") || !anyRowHas(t, tables["studio_photo_lists"], "lists") {
		t.Fatal("seed data must include concealed work photo lists with a photo, a waived item, a reason and an item kept after its schedule was deleted")
	}
	if !anyRowContains(t, tables["crew_photo_items"], "missing_answer", "已經貼磚") || !anyRowHas(t, tables["crew_photo_items"], "missing_asked_at") || !anyRowHas(t, tables["cases"], "construction_finished_at") {
		t.Fatal("seed data must include a missing photo answer the designer turned down and a case whose construction was declared finished")
	}
	if !anyRowContains(t, tables["studio_profile"], "brand_color", "#27415e") {
		t.Fatalf("seed data must include a studio colour, got %s", tables["studio_profile"])
	}
	if !strings.Contains(string(tables["studio_profile"]), `"year_goal":1200000`) {
		t.Fatalf("seed data must include what the designer wants to earn, got %s", tables["studio_profile"])
	}
	if wording, err := json.Marshal(seededMessageStyle); err != nil || !anyRowContains(t, tables["studio_profile"], "message_style", string(wording)) {
		t.Fatal("seed data must include the designer's own message wording")
	}
	if !anyRowHas(t, tables["studio_work_standards"], "lists") || !anyRowContains(t, tables["crew_assignments"], "work_standards", `["防水做兩底三度"]`) || !anyRowContains(t, tables["crew_content_views"], "known", `{"note": "", "pins": [], "outlets": [], "standards": ["防水做兩底三度"]}`) {
		t.Fatal("seed data must include studio work standards and a crew schedule whose standards the crew saw")
	}
	if !anyRowHas(t, tables["studio_take_over_checks"], "lists") || !anyRowHas(t, tables["crew_take_overs"], "crew_issue_id") {
		t.Fatal("seed data must include the studio take-over checks and a crew that took over with a problem")
	}
	if !anyRowHas(t, tables["studio_leave_checks"], "lists") || !anyRowHas(t, tables["site_leave_checks"], "crew_assignment_id") {
		t.Fatal("seed data must include the studio leave checks and a crew that checked the site before leaving")
	}
	if !anyRowHas(t, tables["crew_requests"], "line_sent_at") {
		t.Fatal("seed data must include a crew request reply sent on LINE")
	}
	if !anyRowIsTrue(t, tables["case_todos"], "for_client") || !anyRowContains(t, tables["case_todos"], "client_reply", "選 B 款") {
		t.Fatal("seed data must include a client-assigned todo the client finished with a reply")
	}
	if !anyRowHas(t, tables["case_todos"], "designer_ack_at") || !anyRowContains(t, tables["case_todos"], "designer_ack_note", "B 款下週叫貨") {
		t.Fatal("seed data must include a client-finished todo the designer acknowledged with a note")
	}
	if !anyRowContains(t, tables["before_after_pairs"], "space", "客浴") {
		t.Fatal("seed data must include a before-after pair")
	}
	if !anyRowContains(t, tables["weekly_reports"], "words", "浴室的顏色出來了") || !anyRowHas(t, tables["weekly_report_photos"], "before_photo_id") {
		t.Fatal("seed data must include a weekly report with a same-angle pair")
	}
	if !anyRowContains(t, tables["photo_spots"], "name", "客浴角落") || !anyRowContains(t, tables["photos"], "spot_taken_on", "2026-11-02") || !anyRowHas(t, tables["before_after_pairs"], "photo_spot_id") {
		t.Fatal("seed data must include a photo spot whose first and last photos became a before-after pair")
	}
	if !anyRowContains(t, tables["photo_dimensions"], "space", "主臥") || !anyRowIsTrue(t, tables["photo_dimensions"], "measure_photo") {
		t.Fatal("seed data must include dimensions drawn on a measure photo")
	}
	if !anyRowHas(t, tables["client_supplied_items"], "status_at") || !anyRowContains(t, tables["client_supplied_items"], "status_by", store.ClientItemByClient) {
		t.Fatal("seed data must include a client supplied item the client marked bought")
	}
	if !anyRowContains(t, tables["material_orders"], "vendor", "大同建材") || !anyRowMatches(t, tables["material_orders"], "arrived_on", func(v any) bool { return v != "" }) {
		t.Fatal("seed data must include an arrived material order")
	}
	if !anyRowHas(t, tables["material_orders"], "selection_id") || !anyRowHas(t, tables["material_selections"], "crew_supplied_at") ||
		!anyRowMatches(t, tables["materials"], "lead_days", func(v any) bool { return fmt.Sprint(v) == "14" }) {
		t.Fatal("seed data must include an order made from a selection, a selection the crew supplies and a material with lead days")
	}
	if !anyRowContains(t, tables["material_selections"], "decide_by_set", "2027-01-08") || !anyRowContains(t, tables["material_selections"], "decide_seen_from", "2027-01-05") {
		t.Fatal("seed data must include a selection whose decide-by day changed after the client saw it")
	}
	if !anyRowHas(t, tables["material_orders"], "expense_id") {
		t.Fatal("seed data must include a material order recorded as an expense")
	}
	if !anyRowHas(t, tables["handover_items"], "photo_id") || !anyRowHas(t, tables["handover_items"], "received_at") || !anyRowHas(t, tables["cases"], "handover_signed_at") {
		t.Fatal("seed data must include a signed handover list with a photo")
	}
	if !anyRowIsTrue(t, tables["client_feedback"], "consent_photos") || !anyRowHas(t, tables["cases"], "feedback_reminded_at") {
		t.Fatal("seed data must include client feedback with photo consent and a feedback reminder")
	}
	if !anyRowHas(t, tables["cases"], "warranty_checkin_sent_at") {
		t.Fatal("seed data must include a warranty check-in marked sent")
	}
	if !anyRowContains(t, tables["crew_assignments"], "handoff_note", "冷熱水管走天花") || !anyRowHas(t, tables["crew_assignments"], "handoff_hidden_at") || !anyRowHas(t, tables["photos"], "crew_handoff_assignment_id") {
		t.Fatal("seed data must include a hidden crew handoff note with a photo")
	}
	if !anyRowContains(t, tables["crew_assignments"], "designer_memo", "收邊細、會準時") {
		t.Fatal("seed data must include a private line about a crew")
	}
	if !anyRowContains(t, tables["crew_assignments"], "rework_note", "門檻收邊再補") || !anyRowHas(t, tables["crew_assignments"], "rework_done_at") ||
		!anyRowHas(t, tables["crew_assignments"], "done_confirmed_at") || !anyRowHas(t, tables["photos"], "crew_rework_assignment_id") {
		t.Fatal("seed data must include a confirmed crew done report after a rework request with a photo")
	}
	if !anyRowHas(t, tables["client_supplied_items"], "size_used") || !anyRowHas(t, tables["photos"], "client_item_id") {
		t.Fatal("restored client item sizes lost the used size or the label photo")
	}
	if !anyRowHas(t, tables["photos"], "client_todo_id") {
		t.Fatal("seed data must include a photo the client attached to a finished todo")
	}
	if !anyRowIsTrue(t, tables["milestone_payments"], "invoice_not_needed") {
		t.Fatal("seed data must include a payment marked as needing no invoice")
	}
	if !anyRowHas(t, tables["payment_milestones"], "last_reminded_at") {
		t.Fatal("seed data must include a payment reminder")
	}
	if !anyRowHas(t, tables["settlements"], "last_reminded_at") || !anyRowHas(t, tables["cases"], "acceptance_reminded_at") {
		t.Fatal("seed data must include a settlement reminder and an acceptance reminder")
	}
	if !anyRowHas(t, tables["document_approvals"], "confirmed_at") || !anyRowHas(t, tables["document_approvals"], "last_reminded_at") {
		t.Fatal("seed data must include a client-confirmed drawing that was reminded first")
	}
	if !anyRowIsTrue(t, tables["case_documents"], "needs_crew_check") || !anyRowContains(t, tables["case_documents"], "revision_trades", "水電") || !anyRowHas(t, tables["crew_drawing_views"], "crew_assignment_id") {
		t.Fatal("seed data must include a drawing change that a crew confirmed")
	}
	if !anyRowIsTrue(t, tables["case_documents"], "pins_unchecked") || !anyRowHas(t, tables["plan_pins"], "cabinet_id") || !anyRowContains(t, tables["plan_pins"], "note", "這面牆不能打") {
		t.Fatal("seed data must include pins on a drawing that wait for a check")
	}
	if !anyRowContains(t, tables["crew_contacts"], "insurance_note", "國泰產險") || !anyRowContains(t, tables["crew_contacts"], "insurance_updated_by", store.CrewInsuranceByCrew) {
		t.Fatal("seed data must include crew insurance the crew filled in")
	}
	if !anyRowContains(t, tables["crew_bank_accounts"], "account_no", "123456789012") || !anyRowHas(t, tables["crew_payouts"], "payee") || !anyRowHas(t, tables["crew_payout_expenses"], "payout_id") {
		t.Fatal("seed data must include a crew bank account and a crew waiting to be paid")
	}
	if !anyRowHas(t, tables["crew_pay_notices"], "expense_id") {
		t.Fatal("seed data must include a payment the crew was not told about")
	}
	if !anyRowHas(t, tables["labor_receipts"], "returned_at") || !anyRowContains(t, tables["labor_receipt_expenses"], "work", "林宅 水電") {
		t.Fatal("seed data must include a labor receipt that came back signed")
	}
	if !anyRowContains(t, tables["vendor_checks"], "vendor", "大同磁磚") || !anyRowHas(t, tables["vendor_check_lines"], "vendor_amount") {
		t.Fatal("seed data must include a half-checked vendor statement")
	}
	if !anyRowIsTrue(t, tables["design_proposal_options"], "chosen") || !anyRowContains(t, tables["design_proposal_items"], "reaction", store.ProposalLiked) ||
		!anyRowContains(t, tables["design_proposals"], "client_comment", "喜歡深一點") {
		t.Fatal("seed data must include a design proposal the client answered")
	}
	if !anyRowContains(t, tables["inspirations"], "note", "電視牆收邊") || !anyRowHas(t, tables["photos"], "inspiration_id") || !anyRowContains(t, tables["first_meeting_photos"], "reaction", "like") {
		t.Fatal("seed data must include a library photo that is linked to a case photo")
	}
	if !anyRowHas(t, tables["portfolio_works"], "published_at") || !anyRowContains(t, tables["portfolio_works"], "agreed_how", "line") ||
		!anyRowIsTrue(t, tables["portfolio_photos"], "is_cover") || !anyRowHas(t, tables["portfolio_links"], "intake_id") {
		t.Fatal("seed data must include a published portfolio work sent to a prospect")
	}
	if !anyRowHas(t, tables["material_selections"], "proposal_item_id") {
		t.Fatal("seed data must include a selection made from a design proposal")
	}
	for _, column := range []string{"selection_id", "proposal_option_id", "proposal_item_id"} {
		if !anyRowHas(t, tables["family_opinions"], column) {
			t.Fatalf("seed data must include a family opinion with %s", column)
		}
	}
	if !anyRowHas(t, tables["share_links"], "sent_at") || !anyRowHas(t, tables["change_orders"], "parked_at") {
		t.Fatal("seed data must include a link recorded as sent and a draft the designer set aside")
	}
	if !anyRowContains(t, tables["line_items"], "space", "主臥") {
		t.Fatal("seed data must include a quote line that belongs to a room")
	}
	if !anyRowMatches(t, tables["line_items"], "usual_price", func(usual any) bool { return usual == float64(9999) }) || !anyRowMatches(t, tables["line_items"], "usual_cost", func(cost any) bool { return cost == float64(2600) }) {
		t.Fatal("seed data must include a line lowered for one client with a guessed cost")
	}
	if !anyRowHas(t, tables["line_items"], "selection_id") || !anyRowHas(t, tables["selection_take_backs"], "change_order_id") {
		t.Fatal("seed data must include a change order line made from a selection and one the client took back")
	}
	if !anyRowHas(t, tables["material_selections"], "change_order_id") || !anyRowHas(t, tables["material_selections"], "rejected_at") {
		t.Fatal("seed data must include a price difference made into a change order and options the client did not like")
	}
	if !anyRowContains(t, tables["client_needs"], "skip_reason", "預算先留給廚房") || !anyRowIsTrue(t, tables["client_needs"], "added_by_client") || !anyRowContains(t, tables["client_need_confirmations"], "confirmed_by", "王太太") {
		t.Fatal("seed data must include a needs list the client added to and confirmed, with one need left out")
	}
	if !anyRowContains(t, tables["need_landings"], "kind", "cabinet") {
		t.Fatal("seed data must include a need that landed in a cabinet")
	}
	if !anyRowIsTrue(t, tables["case_outlets"], "added_by_client") || !anyRowHas(t, tables["case_outlets"], "height_cm") || !anyRowHas(t, tables["crew_content_views"], "changes_seen_at") {
		t.Fatal("seed data must include outlets with a height, one the client asked for, and a list the electrician reopened after a change")
	}
	filled := func(value any) bool { return value != nil && value != "" }
	if !anyRowMatches(t, tables["case_outlet_lists"], "sent_lines", filled) || !anyRowIsTrue(t, tables["case_outlet_lists"], "unsent") || !anyRowMatches(t, tables["crew_content_views"], "done", filled) {
		t.Fatal("seed data must include an outlet list edited after it was sent, and the content a crew finished with")
	}
	if !anyRowContains(t, tables["line_items"], "outlet_kind", "雙插") {
		t.Fatal("seed data must include a quote line counted from the outlet list")
	}
	if !anyRowIsTrue(t, tables["case_cabinets"], "added_by_client") || !anyRowIsTrue(t, tables["case_cabinets"], "to_ceiling") || !anyRowHas(t, tables["case_cabinets"], "width_cm") ||
		!anyRowIsTrue(t, tables["case_cabinet_lists"], "unsent") || !anyRowContains(t, tables["line_items"], "cabinet_kind", "系統櫃 高櫃") {
		t.Fatal("seed data must include cabinets to the ceiling with a width, one the client asked for, an unsent edit and a quote line measured from the list")
	}
	if !anyRowIsTrue(t, tables["case_lights"], "added_by_client") || !anyRowHas(t, tables["case_lights"], "length_cm") || !anyRowHas(t, tables["case_lights"], "watts") ||
		!anyRowIsTrue(t, tables["case_light_lists"], "unsent") || !anyRowMatches(t, tables["case_light_confirmations"], "lines", filled) || !anyRowContains(t, tables["line_items"], "light_kind", "嵌燈 9W") {
		t.Fatal("seed data must include a light strip with a length, a light the client asked for, an unsent edit and a quote line counted from the list")
	}
	if !anyRowIsTrue(t, tables["case_doors"], "added_by_client") || !anyRowHas(t, tables["case_doors"], "width_cm") || !anyRowIsTrue(t, tables["case_door_lists"], "unsent") ||
		!anyRowMatches(t, tables["case_door_confirmations"], "lines", filled) || !anyRowContains(t, tables["line_items"], "door_kind", "房間門") {
		t.Fatal("seed data must include a door with a size, a door the client asked for, an unsent edit and a quote line counted from the list")
	}
	if !anyRowIsTrue(t, tables["case_aircons"], "added_by_client") || !anyRowHas(t, tables["case_aircons"], "cooling_w") || !anyRowIsTrue(t, tables["case_aircon_lists"], "unsent") ||
		!anyRowMatches(t, tables["case_aircon_confirmations"], "lines", filled) || !anyRowContains(t, tables["line_items"], "aircon_kind", "壁掛式 3.6 kW") {
		t.Fatal("seed data must include an aircon with a capacity, an aircon the client asked for, an unsent edit and a quote line counted from the list")
	}
	if !anyRowHas(t, tables["case_surfaces"], "selection_id") || !anyRowIsTrue(t, tables["case_surfaces"], "skipped") || !anyRowContains(t, tables["case_surfaces"], "part", "衣櫃後面") || !anyRowContains(t, tables["line_items"], "surface_kind", "主臥 牆面漆（牆面）") {
		t.Fatal("seed data must include a surface with a selection, a part that is not covered and a quote line measured from the surfaces")
	}
	if !anyRowContains(t, tables["client_list_asks"], "message", "電視櫃太長") || !anyRowContains(t, tables["line_items"], "list_detail", "主臥衣櫃 寬 240 cm") {
		t.Fatal("seed data must include a list sent back by the client and a quote line that says which cabinets it covers")
	}
	if !anyRowHas(t, tables["case_estimates"], "sent_at") || !anyRowContains(t, tables["estimate_defaults"], "trade", "水電") {
		t.Fatal("seed data must include a sent estimate and a remembered default")
	}
	if !anyRowHas(t, tables["design_agreements"], "confirmed_at") || !anyRowHas(t, tables["payment_milestones"], "design_agreement_id") {
		t.Fatal("seed data must include a signed design agreement with its billing milestones")
	}
	if !anyRowHas(t, tables["construction_contracts"], "confirmed_at") || !anyRowHas(t, tables["construction_contracts"], "facts") {
		t.Fatal("seed data must include a signed construction contract with its snapshot")
	}
	if !anyRowHas(t, tables["design_steps"], "done_at") || !anyRowHas(t, tables["design_steps"], "first_due_on") {
		t.Fatal("seed data must include a finished design step and one whose date changed")
	}
	if !anyRowHas(t, tables["design_steps"], "change_seen_at") || !anyRowHas(t, tables["design_steps"], "skipped_at") {
		t.Fatal("seed data must include a changed design date the client acknowledged and a step that is not needed")
	}
	if !anyRowContains(t, tables["design_agreements"], "credit_mode", string(domain.DesignCreditPercent)) || !anyRowIsTrue(t, tables["quotes"], "design_credit_applied") {
		t.Fatal("seed data must include a quote that deducts the agreed design credit")
	}
	if !anyRowContains(t, tables["client_requests"], "source_kind", string(store.ShareDesignAgreement)) {
		t.Fatal("seed data must include a question asked before signing")
	}
	for _, excluded := range store.BackupExcludedTables() {
		if _, ok := tables[excluded]; ok {
			t.Fatalf("table %s must not be in the backup", excluded)
		}
	}

	targetStore := storetest.OpenWithPhotos(t, blobs)
	counts, err := targetStore.RestoreTables(context.Background(), tables, false)
	if err != nil || len(counts) != len(tables) {
		t.Fatalf("dry run: %v %+v", err, counts)
	}
	if _, err := targetStore.RestoreTables(context.Background(), tables, true); err != nil {
		t.Fatalf("restore: %v", err)
	}
	target := newTestClientWithStore(t, targetStore)
	*target.clock = *source.clock
	target.login()
	second := target.rawExport()
	if differing := differingSections(withoutExportTimes(first), withoutExportTimes(second)); len(differing) > 0 {
		t.Fatalf("export after restore differs in %v", differing)
	}

	live, dead := fileNamesIn(t, tables["photos"]), fileNamesIn(t, tables["pending_file_deletions"])
	if deletions, err := targetStore.RetryFileDeletions(t.Context()); err != nil || deletions != (store.FileDeletions{Deleted: len(dead)}) {
		t.Fatalf("file deletions carried over: %+v %v", deletions, err)
	}
	if missing := missingFiles(blobsDir, live); len(missing) > 0 {
		t.Fatalf("files of live cases deleted after a restore: %v", missing)
	}
	if missing := missingFiles(blobsDir, dead); len(missing) != len(dead) {
		t.Fatalf("files of deleted data left after a restore: %d of %d", len(dead)-len(missing), len(dead))
	}

	var created store.CaseWithSummary
	target.do(http.MethodPost, "/api/cases", map[string]any{"name": "還原後新案"}, http.StatusCreated, &created)
	cases, _ := first["cases"].([]any)
	if int(created.ID) <= len(cases) {
		t.Fatalf("new case id %d reuses a restored id", created.ID)
	}

	if _, err := targetStore.RestoreTables(context.Background(), tables, true); !errors.Is(err, store.ErrRestoreTargetNotEmpty) {
		t.Fatalf("restore into a non-empty database: %v", err)
	}
}

func TestRestoreRejectsTablesAndColumnsThisVersionDoesNotKnow(t *testing.T) {
	t.Parallel()
	target := storetest.Open(t)
	unknownTable := map[string]json.RawMessage{"future_table": json.RawMessage(`[]`)}
	if _, err := target.RestoreTables(context.Background(), unknownTable, false); !errors.Is(err, store.ErrRestoreIncompatible) {
		t.Fatalf("unknown table: %v", err)
	}
	unknownColumn := map[string]json.RawMessage{"cases": json.RawMessage(`[{"id":1,"future_column":"x"}]`)}
	if _, err := target.RestoreTables(context.Background(), unknownColumn, false); !errors.Is(err, store.ErrRestoreIncompatible) {
		t.Fatalf("unknown column: %v", err)
	}
}

var seededMessageStyle = store.MessageStyle{Crew: store.MessageVoice{Title: "大哥", Closing: "再麻煩了"}}

func anyRowHas(t *testing.T, rows json.RawMessage, column string) bool {
	t.Helper()
	var decoded []map[string]any
	if err := json.Unmarshal(rows, &decoded); err != nil {
		t.Fatal(err)
	}
	for _, row := range decoded {
		if row[column] != nil {
			return true
		}
	}
	return false
}

func anyRowIsTrue(t *testing.T, rows json.RawMessage, column string) bool {
	t.Helper()
	var decoded []map[string]any
	if err := json.Unmarshal(rows, &decoded); err != nil {
		t.Fatal(err)
	}
	for _, row := range decoded {
		if row[column] == true {
			return true
		}
	}
	return false
}

func anyRowMatches(t *testing.T, rows json.RawMessage, column string, match func(any) bool) bool {
	t.Helper()
	var decoded []map[string]any
	if err := json.Unmarshal(rows, &decoded); err != nil {
		t.Fatal(err)
	}
	for _, row := range decoded {
		if match(row[column]) {
			return true
		}
	}
	return false
}

func anyRowContains(t *testing.T, rows json.RawMessage, column, value string) bool {
	t.Helper()
	var decoded []map[string]any
	if err := json.Unmarshal(rows, &decoded); err != nil {
		t.Fatal(err)
	}
	for _, row := range decoded {
		if row[column] == value {
			return true
		}
	}
	return false
}

func (tc *testClient) seedAnsweredSelections(caseID int64) {
	tc.t.Helper()
	upgrade := tc.addSelection(caseID, store.SelectionInput{Location: "客廳", Item: "地板", Spec: "海島型", Trade: "木作", PriceDelta: delta(12000)})
	curtain := tc.addSelection(caseID, store.SelectionInput{Location: "主臥", Item: "窗簾", Spec: "米色"})
	paint := tc.addSelection(caseID, store.SelectionInput{Location: "主臥", Item: "乳膠漆", Spec: "百合白", Trade: "油漆"})
	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &link)
	tc.markShareSent(link.Token)
	tc.saySelectionOpinion(link.Token, upgrade.ID, "太太", "喜歡淺一點")
	tc.anonymous().do(http.MethodPost, "/api/share/"+link.Token+"/confirm", confirmRequest{Name: "王太太", Choices: []int64{upgrade.ID, paint.ID}, Seen: tc.seenSelections(link.Token), Replies: []store.SelectionReply{{SelectionID: curtain.ID, None: true, Comment: "想要遮光"}}}, http.StatusOK, nil)
	mirror := tc.addSelection(caseID, store.SelectionInput{Location: "客浴", Item: "鏡櫃", Spec: "白色"})
	tc.confirmSelections(caseID, mirror.ID)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/selections/%d/take-back", link.Token, mirror.ID), store.SelectionTakeBackInput{Name: "王太太"}, http.StatusOK, nil)
	for _, day := range []string{"2027-01-05", "2027-01-08"} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/decide-by", mirror.ID), store.SelectionDecideByInput{DecideBy: &day}, http.StatusNoContent, nil)
		tc.anonymous().shareView(link.Token)
	}
	counter := tc.addSelection(caseID, store.SelectionInput{Location: "廚房", Item: "檯面", Spec: "石英石", PriceDelta: delta(8000)})
	tc.confirmSelections(caseID, counter.ID)
	var order store.ChangeOrder
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selection-change-order", caseID), store.SelectionChangeOrderInput{SelectionIDs: []int64{upgrade.ID, counter.ID}}, http.StatusOK, &order)
	tc.anonymous().do(http.MethodPost, fmt.Sprintf("/api/share/%s/selections/%d/take-back", link.Token, counter.ID), store.SelectionTakeBackInput{Name: "王太太"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/park", order.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/lead-days", upgrade.ID), store.SelectionLeadDaysInput{LeadDays: 14, Vendor: "大同建材"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selection-orders", caseID), store.SelectionOrdersInput{
		Orders: []store.SelectionOrderInput{{SelectionID: upgrade.ID, Vendor: "大同建材", Note: "客廳"}}, CrewSupplied: []int64{paint.ID}}, http.StatusCreated, nil)
}

func (tc *testClient) seedChangedDesignStep(caseID int64, progressToken string) {
	tc.t.Helper()
	steps := tc.startDesignSteps(caseID, "2026-12-01").Steps
	tc.markDesignSteps(caseID, true, steps[0])
	tc.do(http.MethodPost, "/api/share-links/"+progressToken+"/sent", nil, http.StatusNoContent, nil)
	if changed := tc.changeDesignStep(steps[1], "2026-12-09", true); changed.Steps[1].ChangedFrom == "" {
		tc.t.Fatal("seed needs a design step whose date changed after the client could see it")
	}
	tc.anonymous().do(http.MethodPost, "/api/share/"+progressToken+"/design-dates-seen", store.DesignDatesSeenInput{Dates: []store.SeenDesignDate{{StepID: steps[1].ID, DueOn: "2026-12-09"}}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/design-steps/%d/skip", steps[3].ID), store.DesignStepSkipInput{Skipped: true}, http.StatusOK, nil)
}

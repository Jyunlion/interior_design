package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (tc *testClient) archive(caseID int64) {
	tc.t.Helper()
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/archive", caseID), nil, http.StatusOK, nil)
}

func (tc *testClient) archivedReplies() []store.ArchivedReply {
	tc.t.Helper()
	var replies []store.ArchivedReply
	tc.do(http.MethodGet, "/api/archived-replies", nil, http.StatusOK, &replies)
	return replies
}

func (tc *testClient) activityOf(caseID int64) []store.Activity {
	tc.t.Helper()
	var activities []store.Activity
	tc.do(http.MethodGet, "/api/activity", nil, http.StatusOK, &activities)
	return slices.DeleteFunc(activities, func(a store.Activity) bool { return a.CaseID != caseID })
}

func TestClientActionsAfterArchivingReachHome(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 10, 2, 0, 0, 0, time.UTC)
	caseID, milestones, token := tc.confirmedSettlementWithRequests()
	progress := tc.sharedProgressToken(caseID)
	client := tc.anonymous()
	client.do(http.MethodPost, "/api/share/"+progress+"/requests", map[string]any{"description": "封存前問的", "name": "王太太"}, http.StatusCreated, nil)
	visit := tc.assignmentLink(tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "阿拆", StartsOn: "2026-12-09", EndsOn: "2026-12-10"}))
	*tc.clock = tc.clock.Add(time.Hour)
	tc.archive(caseID)
	if left := tc.activityOf(caseID); len(left) != 0 {
		t.Fatalf("what happened before archiving is still listed: %+v", left)
	}
	if replies := tc.archivedReplies(); len(replies) != 0 {
		t.Fatalf("what was open before archiving is a new action: %+v", replies)
	}

	*tc.clock = tc.clock.Add(time.Hour)
	client.do(http.MethodPost, "/api/share/"+token+"/confirm", map[string]string{"name": "王小明"}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+progress+"/requests", map[string]any{"description": "封存後問的", "name": "王太太"}, http.StatusCreated, nil)
	client.do(http.MethodPost, "/api/share/"+visit+"/done", map[string]any{"name": "阿拆", "photoIds": []int64{}}, http.StatusOK, nil)
	asked := *tc.clock
	*tc.clock = tc.clock.Add(time.Hour)
	client.do(http.MethodPost, "/api/share/"+milestones[1].ShareToken+"/transfer", transferInput(150000, "2026-12-10", ""), http.StatusCreated, nil)

	kinds := []store.ActivityKind{}
	for _, activity := range tc.activityOf(caseID) {
		if !activity.Archived {
			t.Errorf("%s does not say the case is archived", activity.Kind)
		}
		kinds = append(kinds, activity.Kind)
	}
	slices.Sort(kinds)
	if want := []store.ActivityKind{store.ActivityClientRequest, store.ActivitySettlementSigned, store.ActivityTransferReported}; !slices.Equal(kinds, want) {
		t.Fatalf("activity = %v, want %v", kinds, want)
	}
	replies := tc.archivedReplies()
	if len(replies) != 1 || replies[0].CaseID != caseID || replies[0].Transfers != 1 || replies[0].MilestoneID != milestones[1].ID || replies[0].Requests != 1 || replies[0].Repairs != 0 || !replies[0].Since.Equal(asked) {
		t.Fatalf("archived replies = %+v", replies)
	}
	if listed := tc.listedCases(); len(listed) != 0 {
		t.Fatalf("the archived case is back in the case list: %+v", listed)
	}

	var reported []store.TransferReport
	for _, m := range tc.milestones(caseID) {
		reported = append(reported, m.TransferReports...)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/transfer-reports/%d/dismiss", reported[0].ID), map[string]string{"reason": "尚未收到這筆款項"}, http.StatusOK, nil)
	if left := tc.archivedReplies(); len(left) != 1 || left[0].Transfers != 0 || left[0].Requests != 1 {
		t.Fatalf("after answering the transfer: %+v", left)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/unarchive", caseID), nil, http.StatusOK, nil)
	if left := tc.archivedReplies(); len(left) != 0 {
		t.Fatalf("an active case is in the archived list: %+v", left)
	}
}

func TestRepairFiledAfterArchivingWaitsUntilHandled(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	caseID := tc.newCase("老案")
	var acceptance shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &acceptance)
	tc.anonymous().do(http.MethodPost, "/api/share/"+acceptance.Token+"/confirm", map[string]string{"name": "王先生"}, http.StatusOK, nil)
	progress := tc.sharedProgressToken(caseID)
	tc.laterDays(1)
	tc.archive(caseID)
	tc.laterDays(1)
	tc.anonymous().do(http.MethodPost, "/api/share/"+progress+"/repairs", map[string]any{"location": "主浴", "description": "漏水", "name": "王先生"}, http.StatusCreated, nil)
	if activity := tc.activityOf(caseID); len(activity) != 1 || activity[0].Kind != store.ActivityRepairReported {
		t.Fatalf("activity = %+v", activity)
	}
	tc.laterDays(20)
	if replies := tc.archivedReplies(); len(replies) != 1 || replies[0].Repairs != 1 {
		t.Fatalf("an unhandled repair left home after two weeks: %+v", replies)
	}
	var repairs []store.RepairRequest
	tc.do(http.MethodGet, fmt.Sprintf("/api/cases/%d/repairs", caseID), nil, http.StatusOK, &repairs)
	tc.do(http.MethodPost, fmt.Sprintf("/api/repairs/%d/handled", repairs[0].ID), nil, http.StatusOK, nil)
	if replies := tc.archivedReplies(); len(replies) != 0 {
		t.Fatalf("a handled repair still waits: %+v", replies)
	}
}

func TestMoneyOwedByAnArchivedCaseIsMarkedAndMatched(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	*tc.clock = time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC)
	caseID, milestones := tc.requestedMilestoneFor("陳先生", 30000, 20000)
	tc.archive(caseID)
	*tc.clock = time.Date(2026, 12, 14, 2, 0, 0, 0, time.UTC)
	tc.login()

	overview := tc.receivables()
	owed := receivableOf(t, overview, milestones[0].ID)
	if !owed.CaseArchived || owed.Amount != 30000 || overview.Outstanding != 30000 || overview.Overdue != 30000 {
		t.Errorf("money page = %d owed, %d overdue, row %+v", overview.Outstanding, overview.Overdue, owed)
	}
	if len(overview.UnbilledCases)+len(overview.BillingReady)+len(overview.RetentionDue) != 0 {
		t.Errorf("an archived case is asked to bill again: %+v", overview)
	}
	report := tc.monthlyReport("2026-12")
	if report.Outstanding != 30000 || len(report.Receivables) != 1 || !report.Receivables[0].CaseArchived {
		t.Errorf("monthly report = %d, %+v", report.Outstanding, report.Receivables)
	}
	line := tc.matchBankStatement("2026/12/11 轉帳 30,000 1,080,000 陳先生").Lines[0]
	if line.Confidence != domain.DepositAmountOnly || line.Suggestion == nil || line.Suggestion.MilestoneID != milestones[0].ID {
		t.Errorf("bank statement line = %+v, suggestion %+v", line, line.Suggestion)
	}
}

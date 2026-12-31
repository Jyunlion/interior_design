package httpapi

import (
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

var (
	summaryShownToClients = strings.Fields(`
		ConfirmedQuoteTotal ApprovedChangeTotal PendingChangeTotal ContractTotal ContractTax TaxRate ChangeOrderPercent ChangeOrderWarning
		PaidTotal OverduePaymentsCount SignedDocumentsCount OpenPunchItems PendingSelections RetentionDue QuoteWaitingDays QuoteExpiresInDays
		WarrantyCheckinDue OverpaymentDue StillDesigning`)

	summaryShownToPeers = strings.Fields(`
		ConfirmedQuoteTotal ApprovedChangeTotal PendingChangeTotal ContractTotal ContractTax TaxRate ChangeOrderPercent ChangeOrderWarning
		PaidTotal SignedDocumentsCount OpenPunchItems PendingSelections ExpenseTotal OverdueTodos TodosDue OpenRepairs OpenDefectReports
		ChangeReplyOverdue DesignFeeTotal DesignPaidTotal RetentionDue BillingReady QuoteWaitingDays QuoteExpiresInDays ClientTodos
		OverdueClientTodos ClientRemindsDue ClientRemindsExpired OpenClientRequests OpenQuoteQuestions OpenAgreementQuestions
		OpenContractQuestions OpenSelectionQuestions OpenDrawingQuestions OpenMeetingQuestions OpenSettlementQuestions OpenCrewRequests
		AppointmentRequests PendingCrewClaims OverdueCrewReports ClientItemsDue DrawingsWaiting DrawingRemindsDue DrawingRemindsBlocking
		SelectionRemindsDue FeedbackDue InvoiceReady UnpaidLabor UnpaidLaborAmount UnpaidLaborScheduleID CrewInsuranceDue
		CrewInsuranceContactIDs WarrantyCheckinDue CrewDoneToConfirm MaterialOrdersOverdue MaterialOrdersLate MaterialOrdersBlocking
		OpenCrewIssues WaitingCrewIssues CrewChangeDrafts ChangeDrafts CrewResultsToTell ChangeOrdersToShift SelectionsToRedo
		SelectionsToPrice SelectionsToOrder SelectionDecisions SelectionPrices UnsentShares UnsentEdits UnsentSharesBlocking
		OutdatedCreditQuotes PayablesDue PayablesDueAmount PayablesDueOn NextCrewRequest DeliveriesToday DelayRisks UnseenDrawings
		UnseenCrewChanges ProfitDrop RefundedTotal OverpaymentDue StillDesigning`)
)

func filledSummary(t *testing.T) store.CaseSummary {
	t.Helper()
	var summary store.CaseSummary
	value := reflect.ValueOf(&summary).Elem()
	for i := range value.NumField() {
		field := value.Field(i)
		switch field.Kind() {
		case reflect.Int, reflect.Int64:
			field.SetInt(1)
		case reflect.Float64:
			field.SetFloat(1)
		case reflect.Bool:
			field.SetBool(true)
		case reflect.String:
			field.SetString("x")
		case reflect.Pointer:
			field.Set(reflect.New(field.Type().Elem()))
		case reflect.Slice:
			field.Set(reflect.MakeSlice(field.Type(), 1, 1))
		case reflect.Map:
			field.Set(reflect.MakeMap(field.Type()))
		default:
			t.Fatalf("%s: fill in %s", value.Type().Field(i).Name, field.Kind())
		}
	}
	return summary
}

func shownSummaryFields(summary store.CaseSummary) []string {
	shown := []string{}
	value := reflect.ValueOf(summary)
	for i := range value.NumField() {
		field := value.Type().Field(i)
		if field.Tag.Get("json") != "-" && !value.Field(i).IsZero() {
			shown = append(shown, field.Name)
		}
	}
	return shown
}

func TestEverySummaryFieldIsDeclaredShownOrClearedOnShareLinks(t *testing.T) {
	t.Parallel()
	for who, link := range map[string]struct {
		clear func(store.CaseSummary) store.CaseSummary
		shown []string
	}{
		"clients": {clientProgressSummary, summaryShownToClients},
		"peers":   {peerSummary, summaryShownToPeers},
	} {
		got := shownSummaryFields(link.clear(filledSummary(t)))
		for _, name := range got {
			if !slices.Contains(link.shown, name) {
				t.Errorf("CaseSummary.%s reaches %s: clear it, or add it to the list of shown fields if they may see it", name, who)
			}
		}
		for _, name := range link.shown {
			if !slices.Contains(got, name) {
				t.Errorf("CaseSummary.%s is listed as shown to %s but is cleared or gone", name, who)
			}
		}
	}
}

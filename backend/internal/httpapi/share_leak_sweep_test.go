package httpapi

import (
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io"
	"maps"
	"net/http"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/photometa/photometatest"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type leakCanary string

const (
	canaryUnitCost      leakCanary = "unit cost"
	canaryCaseNotes     leakCanary = "case notes"
	canaryClientName    leakCanary = "client name"
	canaryClientPhone   leakCanary = "client phone"
	canaryCrewAPhone    leakCanary = "crew A phone"
	canaryCrewBPhone    leakCanary = "crew B phone"
	canaryCrewANote     leakCanary = "crew A assignment note"
	canaryCrewBNote     leakCanary = "crew B assignment note"
	canaryCrewARequest  leakCanary = "crew A material request"
	canaryCrewBRequest  leakCanary = "crew B material request"
	canaryCrewAIssue    leakCanary = "crew A site issue"
	canaryCrewBIssue    leakCanary = "crew B site issue"
	canaryCrewAClaim    leakCanary = "crew A claim"
	canaryCrewBClaim    leakCanary = "crew B claim"
	canaryContactNote   leakCanary = "crew contact note"
	canaryContactLine   leakCanary = "crew contact LINE id"
	canaryCrewAExpense  leakCanary = "crew A expense note"
	canaryCrewBExpense  leakCanary = "crew B expense note"
	canarySupplier      leakCanary = "supplier payee"
	canarySupplierNote  leakCanary = "supplier expense note"
	canaryDepositPayee  leakCanary = "deposit payee"
	canaryDepositNote   leakCanary = "deposit note"
	canaryTodo          leakCanary = "designer todo"
	canaryMeasurement   leakCanary = "measurement note"
	canaryAgendaLine    leakCanary = "line of the designer's meeting agenda"
	canaryAgendaAnswer  leakCanary = "decision on the meeting agenda"
	canaryMeetingAnswer leakCanary = "note of the first meeting"
	canaryMeetingValue  leakCanary = "budget said at the first meeting"
	canaryMeetingOwn    leakCanary = "question of her own for first meetings"
	canaryMaterialOrder leakCanary = "material order vendor"
	canaryMaterialNote  leakCanary = "material order note"
	canaryInternalDoc   leakCanary = "internal document"
	canaryInternalNote  leakCanary = "internal document note"
	canarySignature     leakCanary = "signature image"
	canaryBankAccount   leakCanary = "bank account"
	canaryCashBalance   leakCanary = "cash balance"
	canaryYearGoal      leakCanary = "what the designer wants to earn this year"
	canaryCrewAccount   leakCanary = "bank account of a crew"
	canaryStudioCost    leakCanary = "studio fixed cost"
	canaryStudioAmount  leakCanary = "studio fixed cost amount"
	canaryFurnishing    leakCanary = "furnishing without options yet"
	canaryFurnishBudget leakCanary = "furnishing budget"
	canaryMessageWords  leakCanary = "own message wording"
	canaryOtherCase     leakCanary = "other case"
	canaryOtherCaseNote leakCanary = "other case expense"
	canaryIntakeStyle   leakCanary = "other prospect style note"
	canaryIntakeNote    leakCanary = "client intake designer note"
	canaryCrewAPay      leakCanary = "crew A agreed pay"
	canaryCrewBPay      leakCanary = "crew B agreed pay"
	canaryClientTodo    leakCanary = "client-assigned todo"
	canaryClientReply   leakCanary = "client todo reply"
	canaryTodoAck       leakCanary = "designer todo ack note"
	canaryCrewAPayAck   leakCanary = "crew A pay acknowledgment name"
	canaryCrewBPayAck   leakCanary = "crew B pay acknowledgment name"
	canaryCrewCDayRate  leakCanary = "crew C day rate"
	canaryCrewCLabor    leakCanary = "crew C labor day note"
	canaryCrewADayRate  leakCanary = "crew A day rate on my schedule"
	canaryClientItem    leakCanary = "client supplied item spec note"
	canaryArrangement   leakCanary = "what the designer asks the client to arrange before moving in"
	canaryItemBrand     leakCanary = "brand and model of an appliance the client keeps"
	canaryFeedback      leakCanary = "client feedback comment"
	canaryHandover      leakCanary = "handover item note"
	canaryInvoiceBuyer  leakCanary = "case invoice buyer"
	canaryOtherInvoice  leakCanary = "other case invoice buyer"
	canaryCrewBInsure   leakCanary = "crew B insurance note"
	canaryCaseBudget    leakCanary = "case client budget"
	canaryClientLimit   leakCanary = "most the client said they can pay"
	canaryOtherNotice   leakCanary = "other case stop notice"
	canaryAwayNote      leakCanary = "private note of the designer's days away"
	canaryCrewCHandoff  leakCanary = "crew C handoff note"
	canaryOtherHandoff  leakCanary = "other case handoff note"
	canaryCrewCRework   leakCanary = "crew C rework note"
	canaryCrewARework   leakCanary = "crew A rework note"
	canaryLibraryVendor leakCanary = "library material vendor"
	canaryLibraryPhone  leakCanary = "library material vendor contact"
	canaryLibraryPrice  leakCanary = "library material price"
	canaryLibraryNote   leakCanary = "library material note"
	canarySeenShop      leakCanary = "shop a selection was seen in"
	canarySeenPrice     leakCanary = "price tag of a selection"
	canaryShowroom      leakCanary = "showroom trip"
	canaryInspireNote   leakCanary = "inspiration note"
	canaryInspireSource leakCanary = "inspiration source"
	canaryProposal      leakCanary = "design proposal content"
	canaryProposalNote  leakCanary = "design proposal designer note"
	canaryAgreement     leakCanary = "design agreement terms"
	canaryContract      leakCanary = "construction contract clause"
	canaryManualFee     leakCanary = "manual design fee name"
	canaryEstimate      leakCanary = "estimate factors"
	canaryNeed          leakCanary = "need the client asked for"
	canaryNeedSource    leakCanary = "where the designer imported a need from"
	canaryOutlet        leakCanary = "outlet the electrician installs"
	canaryOutletNote    leakCanary = "client note on an outlet"
	canaryCabinet       leakCanary = "cabinet the carpenter builds"
	canaryCabinetNote   leakCanary = "client note on a cabinet"
	canaryLaterItem     leakCanary = "item postponed to fit the budget"
	canaryLight         leakCanary = "light the electrician installs"
	canaryDoor          leakCanary = "door the carpenter hangs"
	canaryAircon        leakCanary = "aircon the electrician wires"
	canaryLightNote     leakCanary = "client note on a light"
	canaryDoorNote      leakCanary = "client note on a door"
	canaryAirconNote    leakCanary = "client note on an aircon"
	canarySurface       leakCanary = "surface crew A covers with its selection"
	canarySurfaceOwn    leakCanary = "surface material the designer wrote without a selection"
	canarySurfaceElse   leakCanary = "surface of a selection of another trade"
	canaryRecheckA      leakCanary = "what is left of a defect of crew A"
	canaryRecheckElse   leakCanary = "what is left of a defect of another trade"
	canaryExclusion     leakCanary = "line of what a quote leaves out"
	canaryRoom          leakCanary = "room of a quote line of crew A's trade"
	canaryEstimateOff   leakCanary = "amount of an estimate group that is not included"
	canarySelection     leakCanary = "confirmed selection of crew A's trade"
	canarySelectionElse leakCanary = "selection of another trade, waiting selection or selection signer"
	canaryPriceDelta    leakCanary = "selection price difference"
	canaryPickComment   leakCanary = "client comment on a selection"
	canaryFamily        leakCanary = "family opinion on a decided selection or proposal"
	canaryFamilyOpen    leakCanary = "family opinion on a waiting selection"
	canaryDesignStep    leakCanary = "design step after acceptance"
	canaryCrewAPhotos   leakCanary = "crew A concealed photo list"
	canaryCrewBPhotos   leakCanary = "crew B concealed photo list"
	canaryPhotosReason  leakCanary = "crew C reason for missing photos"
	canaryDrawingMemo   leakCanary = "first drawing version memo"
	canaryClientTitle   leakCanary = "title the designer wrote for the client"
	canaryClientWords   leakCanary = "sentence the designer wrote for the client"
	canaryWeekly        leakCanary = "weekly report for the client"
	canaryWeeklyDraft   leakCanary = "weekly report the designer took back"
	canaryNotice        leakCanary = "contact on the notice for the neighbours"
	canaryRevisionA     leakCanary = "drawing change that affects crew A"
	canaryRevisionB     leakCanary = "drawing change that affects crew B"
	canaryRevisionQuiet leakCanary = "drawing change that affects no crew"
	canaryDrawingSeenA  leakCanary = "crew A drawing confirmation name"
	canaryDrawingSeenB  leakCanary = "crew B drawing confirmation name"
	canaryCrewAOldNote  leakCanary = "note crew A saw before it changed"
	canaryStandardA     leakCanary = "crew A work standard"
	canaryStandardB     leakCanary = "crew B work standard"
	canaryStandardList  leakCanary = "studio work standard list"
	canaryPriceNote     leakCanary = "note of a crew price request"
	canaryCrewAQuoted   leakCanary = "crew A price remark"
	canaryCrewBQuoted   leakCanary = "crew B price remark"
	canaryCrewBPrice    leakCanary = "crew B unit price"
	canaryWorkOrderA    leakCanary = "note of crew A's work order"
	canaryWorkOrderB    leakCanary = "note of crew B's work order"
	canaryClaimReasonA  leakCanary = "why crew A's claim was recorded for less"
	canaryQuestionedB   leakCanary = "crew B's question about the work order"
	canaryCrewAMemo     leakCanary = "designer's private line about crew A"
	canaryPhoneTalk     leakCanary = "what the designer and crew A agreed on the phone"
	canaryPlanNote      leakCanary = "designer note pinned on a drawing"
	canaryDimension     leakCanary = "dimension the designer drew on a photo"
	canaryOwnLog        leakCanary = "site log the designer keeps to herself"
)

var commonDeniedKeys = []string{
	"unitCost", "usualPrice", "usualCost", "outletKind", "outletCount", "cabinetKind", "cabinetWidthCm", "lightKind", "lightAmount", "doorKind", "doorCount", "airconKind", "airconCount", "surfaceKind", "surfaceAmount", "targetMarginPercent", "areaCheck", "margins", "margin", "undatedOut", "notIncluded", "missingCosts",
	"expenses", "expenseTotal", "expenseId", "expenseIds", "unpaidExpenses",
	"lastRemindedAt", "remindCount", "lineSentAt", "weeklyReport",
	"notes", "clientPhone", "crewPhone", "crewMemo", "designerMemo", "track", "record", "lastMemo",
	"deposits", "depositsOutstanding", "signatures", "signature", "statementToken",
	"bankName", "bankAccount", "accountName", "payAck", "laborDays", "budget", "overBudget", "budgetText", "budgetQuote", "fromIntake", "pendingChangeCount", "designerNote", "sourceToken", "designSteps", "openDesignSteps", "designDateChanges", "designStepsDue", "unseenDrawings", "unseenCrewChanges", "contentChange", "contentSeenAt", "doneChange", "sentLines", "revisionTrades", "needsCrewCheck",
	"leadDays", "orderBy", "selectionsToOrder", "selectionState", "selectionNow", "crewSupplied", "coverHolds",
	"profitDrop", "profitLevelSeen", "unknownTrades", "materialsExcluded", "materialsMissing", "materialTrades", "crewPrices", "crewPricesBack", "crewPricesOpenIn", "usedTotal", "changedAfterUse",
	"workOrderExtras", "workOrdersQuestioned", "crewPayUnset", "crewReschedules", "standInAnswers", "visitAsks", "lastPay", "crewDatesUntold", "changeOrdersToShift", "addedAfterDone", "noticeOutdated", "contactPhone", "sourceKey", "elsewhere", "unplaced", "unchecked",
	"inspirationId", "styles", "room", "favourite", "proposedCases", "likedByCases", "dislikedByCases", "withoutConsent",
	"belongings", "adultHanging",
}

var clientLinkKinds = []store.ShareKind{
	store.ShareQuote, store.ShareChangeOrder, store.SharePayment, store.ShareProgress, store.ShareAcceptance,
	store.ShareSelections, store.ShareDocument, store.ShareMeeting, store.ShareSettlement, store.ShareDrawingApproval, store.ShareHandover, store.ShareProposal, store.ShareDesignAgreement, store.ShareConstructionContract, store.ShareEstimate, store.ShareNeeds, store.ShareOutlets, store.ShareCabinets, store.ShareLights, store.ShareDoors, store.ShareAircons,
}

type shareLeakRule struct {
	visible     []leakCanary
	allowedKeys []string
	tokenKinds  []store.ShareKind
	ownTokens   []store.ShareKind
	noTokenKeys bool
	shownKeys   []string
	deniedKeys  []string
}

var clientCrewKeys = []string{"workOrders", "crewName", "sundayWork", "agreedPay", "dayRate", "claimedPay", "chargedPay", "directPay", "recordedAmount", "payStages", "splitUnknown", "extraAsks", "asksExtra", "extraTotal", "crewAsked"}

var shareLeakSweep = map[store.ShareKind]shareLeakRule{
	store.ShareQuote:           {visible: []leakCanary{canaryClientName, canaryRoom, canaryExclusion}, tokenKinds: clientLinkKinds, shownKeys: []string{"installments", "versionDiff", "exclusions", "separateDesignFee", "quoteBook", "questions", "replacesVersion", "latestToken"}, deniedKeys: []string{"replacedIds", "newer", "leftOut"}},
	store.ShareChangeOrder:     {visible: []leakCanary{canaryClientName}, tokenKinds: clientLinkKinds, shownKeys: []string{"billing"}},
	store.SharePayment:         {visible: []leakCanary{canaryClientName, canaryBankAccount, canaryInvoiceBuyer}, allowedKeys: []string{"bankName", "bankAccount", "accountName"}, tokenKinds: clientLinkKinds, shownKeys: []string{"installments", "invoiceInfo"}},
	store.ShareProgress:        {visible: []leakCanary{canaryClientName, canaryClientTitle, canaryClientWords, canaryWeekly, canaryRoom, canaryRevisionA, canaryRevisionB, canaryClientTodo, canaryTodoAck, canaryClientItem, canaryArrangement, canaryFeedback, canaryHandover, canaryManualFee, canarySelection, canarySelectionElse, canaryPriceDelta, canaryPickComment, canaryOutlet, canaryOutletNote, canaryCabinet, canaryCabinetNote, canaryLight, canaryLightNote, canaryDoor, canaryDoorNote, canaryAircon, canaryAirconNote, canarySurface, canarySurfaceElse}, tokenKinds: clientLinkKinds, shownKeys: []string{"plans", "surfaces", "spaces", "sizes", "weekAhead", "moveIn", "arrangements", "clientItems", "weekly", "handover", "proposals", "designAgreement", "needs", "outlets", "cabinets", "lights", "doors", "aircons"}, deniedKeys: append([]string{"openedAt", "finishes", "wastePercent", "sizesToReview", "sizeAskedAt", "needsToReview", "outletsToReview", "outletRemindsDue", "cabinetsToReview", "cabinetRemindsDue", "lightsToReview", "lightRemindsDue", "doorsToReview", "doorRemindsDue", "airconsToReview", "airconRemindsDue", "needsReview", "estimateOn", "suggested", "daysBefore", "leftOut", "changeOrderNumber", "drawingViews", "drawingUpdates", "contentUpdate"}, clientCrewKeys...)},
	store.ShareAcceptance:      {visible: []leakCanary{canaryClientName}, tokenKinds: clientLinkKinds, shownKeys: []string{"acceptance"}, deniedKeys: []string{"fixReport", "recheck", "workLeft", "reason"}},
	store.ShareHandover:        {visible: []leakCanary{canaryClientName, canaryHandover}, tokenKinds: clientLinkKinds, shownKeys: []string{"handover"}},
	store.ShareProposal:        {visible: []leakCanary{canaryClientName, canaryProposal}, tokenKinds: clientLinkKinds, shownKeys: []string{"proposal"}},
	store.ShareDesignAgreement: {visible: []leakCanary{canaryClientName, canaryAgreement}, tokenKinds: clientLinkKinds, shownKeys: []string{"designAgreement", "questions"}, deniedKeys: []string{"manualFees", "latestId"}},
	store.ShareEstimate:        {visible: []leakCanary{canaryClientName, canaryEstimate}, tokenKinds: clientLinkKinds, shownKeys: []string{"included", "excluded", "raises", "lowers"}, deniedKeys: []string{"latestId", "lines", "basis", "cases", "source", "caseId"}},
	store.ShareNeeds:           {visible: []leakCanary{canaryClientName, canaryNeed}, tokenKinds: clientLinkKinds, shownKeys: []string{"needs", "skipReason"}, deniedKeys: []string{"status", "needsReview", "sourceKey", "caseId", "remindedAt"}},
	store.ShareOutlets:         {visible: []leakCanary{canaryClientName, canaryOutlet, canaryOutletNote}, tokenKinds: clientLinkKinds, shownKeys: []string{"outlets", "heightCm"}, deniedKeys: []string{"needsReview", "caseId", "remindedAt", "contentUpdate"}},
	store.ShareCabinets:        {visible: []leakCanary{canaryClientName, canaryCabinet, canaryCabinetNote}, tokenKinds: clientLinkKinds, shownKeys: []string{"cabinets", "widthCm", "toCeiling", "holds"}, deniedKeys: []string{"needsReview", "caseId", "remindedAt", "contentUpdate"}},
	store.ShareLights:          {visible: []leakCanary{canaryClientName, canaryLight, canaryLightNote}, tokenKinds: clientLinkKinds, shownKeys: []string{"lights", "watts", "kelvin"}, deniedKeys: []string{"needsReview", "caseId", "remindedAt", "contentUpdate", "areaCm2"}},
	store.ShareDoors:           {visible: []leakCanary{canaryClientName, canaryDoor, canaryDoorNote}, tokenKinds: clientLinkKinds, shownKeys: []string{"doors", "stopper", "swing"}, deniedKeys: []string{"needsReview", "caseId", "remindedAt", "contentUpdate", "doorways"}},
	store.ShareAircons:         {visible: []leakCanary{canaryClientName, canaryAircon, canaryAirconNote}, tokenKinds: clientLinkKinds, shownKeys: []string{"aircons", "coolingW", "outdoor"}, deniedKeys: []string{"needsReview", "caseId", "remindedAt", "contentUpdate", "areas", "circuits", "wiringListed"}},
	store.ShareSelections:      {visible: []leakCanary{canaryClientName, canarySelection, canarySelectionElse, canaryPriceDelta, canaryPickComment, canaryFamilyOpen}, tokenKinds: clientLinkKinds, shownKeys: []string{"priceDelta", "clientComment"}, deniedKeys: []string{"changeOrderId", "changeOrderNumber"}},
	store.ShareDocument:        {visible: []leakCanary{canaryClientName}, tokenKinds: clientLinkKinds},
	store.ShareDrawingApproval: {visible: []leakCanary{canaryClientName}, tokenKinds: clientLinkKinds, shownKeys: []string{"drawingApproval", "questions"}},
	store.ShareMeeting:         {visible: []leakCanary{canaryClientName}, tokenKinds: clientLinkKinds, shownKeys: []string{"questions"}},
	store.ShareSettlement:      {visible: []leakCanary{canaryClientName, canaryBankAccount, canaryManualFee}, allowedKeys: []string{"bankName", "bankAccount", "accountName"}, tokenKinds: clientLinkKinds, shownKeys: []string{"questions"}},
	store.ShareCrew:            {visible: []leakCanary{canaryCrewANote, canaryCrewAOldNote, canaryCrewARequest, canaryCrewAIssue, canaryCrewAClaim, canaryCrewAPay, canaryCrewAPayAck, canaryCrewCHandoff, canaryMaterialNote, canarySelection, canaryCrewAPhotos, canaryRevisionA, canaryDrawingSeenA, canaryStandardA, canaryOutlet, canaryLight, canaryAircon, canaryRoom, canaryWorkOrderA, canaryClaimReasonA, canarySurface}, ownTokens: []store.ShareKind{store.ShareCrewStatement}, shownKeys: []string{"plans", "surfaces", "workOrders", "payStages", "stages", "statementLink", "previousHandoffs", "materials", "selections", "issues", "photoItems", "standards", "drawingUpdates", "drawingViews", "outlets", "lights", "contentUpdate"}, deniedKeys: []string{"finishes", "wastePercent", "cabinets", "holds", "clientNote", "addedByClient", "confirmedVersion", "approval", "previousApproval", "waived", "photosMissingReason", "vendor", "todoId", "changeOrderId", "priceDelta", "clientComment"}},
	store.SharePunch:           {},
	store.ShareCrewStatement:   {visible: []leakCanary{canaryCrewAExpense, canaryCrewAClaim}},
	store.ShareCrewAsk:         {shownKeys: []string{"crewAsk", "location"}, deniedKeys: []string{"candidates", "busy", "replaces", "address", "caseName", "agreedPay"}},
	store.ShareSiteWall:        {visible: []leakCanary{canaryStandardA, canaryStandardB}, shownKeys: []string{"siteWall", "trades", "standards"}, deniedKeys: []string{"agreedPay", "claims", "pay", "siteRules", "address", "clientName", "crewName", "confirmedBy", "plans", "notes", "taxId", "issues", "requests", "statementLink"}},
	store.ShareCrewPrice:       {visible: []leakCanary{canaryPriceNote, canaryCrewAQuoted, canarySelection}, shownKeys: []string{"crewPrice", "material"}, deniedKeys: []string{"quotes", "result", "crewContactId", "materials", "sourceText", "pasted", "selectionId", "replacedIds", "priceDelta", "clientComment", "confirmedBy"}},
	store.ShareCrewSchedule:    {tokenKinds: []store.ShareKind{store.ShareCrew}},
	store.ShareClientIntake:    {allowedKeys: []string{"budget", "budgetText"}},
	store.SharePortfolio:       {allowedKeys: []string{"styles"}, tokenKinds: []store.ShareKind{store.ShareClientIntake}, shownKeys: []string{"works", "items", "intakeToken", "district"}, deniedKeys: []string{"caseId", "caseName", "consent", "casePhotoId", "inspirationId"}},
	store.SharePeer: {
		visible: []leakCanary{
			canaryUnitCost, canaryExclusion, canaryCaseNotes, canaryClientName, canaryClientPhone, canaryCrewAPhone, canaryCrewBPhone, canaryCrewANote, canaryCrewBNote,
			canaryCrewARequest, canaryCrewBRequest, canaryCrewAIssue, canaryCrewBIssue, canaryCrewAClaim, canaryCrewBClaim, canaryCrewAExpense, canaryCrewBExpense, canarySupplier, canarySupplierNote,
			canaryTodo, canaryMeasurement, canaryInternalDoc, canaryInternalNote, canaryCrewAPay, canaryCrewBPay, canaryClientTodo, canaryClientReply,
			canaryTodoAck, canaryFeedback, canaryHandover, canaryMaterialOrder, canaryMaterialNote,
			canaryCrewAPayAck, canaryCrewBPayAck, canaryCrewCDayRate, canaryCrewCLabor, canaryCrewADayRate, canaryCrewCHandoff, canaryCrewCRework, canaryCrewARework, canaryManualFee, canarySelection, canarySelectionElse, canaryPriceDelta, canaryPickComment,
			canaryCrewAPhotos, canaryCrewBPhotos, canaryPhotosReason,
			canaryDrawingMemo, canaryRevisionA, canaryRevisionB, canaryRevisionQuiet, canaryDrawingSeenA, canaryDrawingSeenB, canaryStandardA, canaryStandardB, canaryRoom, canaryClientItem, canaryItemBrand, canaryRecheckA, canaryRecheckElse,
		},
		allowedKeys: []string{"unitCost", "outletKind", "outletCount", "cabinetKind", "cabinetWidthCm", "lightKind", "lightAmount", "doorKind", "doorCount", "airconKind", "airconCount", "surfaceKind", "surfaceAmount", "expenses", "expenseTotal", "expenseId", "expenseIds", "notes", "clientPhone", "crewPhone", "lastRemindedAt", "remindCount", "lineSentAt", "areaCheck", "payAck", "laborDays", "unseenDrawings", "revisionTrades", "needsCrewCheck", "coverHolds"},
		noTokenKeys: true,
	},

	store.ShareConstructionContract: {visible: []leakCanary{canaryClientName, canaryClientPhone, canaryContract}, tokenKinds: clientLinkKinds, shownKeys: []string{"constructionContract", "questions", "signableFrom", "clauses", "facts"}, deniedKeys: []string{"latestId", "expectedOn"}},
}

type leakSweepSeed struct {
	canaries               map[leakCanary]string
	links                  map[store.ShareKind]string
	tokens                 map[string]store.ShareKind
	otherCaseLink          string
	replacedQuoteLink      string
	receiptPhoto           int64
	crewBPhoto             int64
	crewBIssuePhoto        int64
	pairedPhoto            int64
	crewDonePhoto          int64
	weeklyPhoto            int64
	todoPhoto              int64
	internalDoc            int64
	appointmentID          int64
	crewAVisit             int64
	crewBVisit             int64
	crewADayLabor          int64
	crewCVisit             int64
	crewAFinished          int64
	handoffPhoto           int64
	reworkPhoto            int64
	proposalPhoto          int64
	inspirationPhoto       int64
	portfolioPhoto         int64
	selectionPhoto         int64
	otherSelectionPhoto    int64
	draftSelectionPhoto    int64
	crewAItemPhoto         int64
	crewBItemPhoto         int64
	comparedDrawing        int64
	retiredDrawing         int64
	crewWhileWorking       map[string]string
	wallWhileOpen          map[string]string
	moveInBeforeAcceptance map[string]string
}

func (seed *leakSweepSeed) link(kind store.ShareKind, token string) {
	seed.links[kind] = token
	seed.tokens[token] = kind
}

func (tc *testClient) seedSelectionFromLibrary(caseID int64, value func(leakCanary) string) {
	tc.t.Helper()
	price, err := strconv.ParseInt(value(canaryLibraryPrice), 10, 64)
	if err != nil {
		tc.t.Fatal(err)
	}
	material := tc.newMaterial(store.MaterialInput{Trade: "水電", Name: "浴室燈", Spec: "嵌燈 9.5cm 4000K", Vendor: value(canaryLibraryVendor),
		VendorContact: value(canaryLibraryPhone), Price: price, Unit: "盞", Note: value(canaryLibraryNote)})
	prefilled := tc.selectionFromMaterial(caseID, material.ID)
	prefilled.Location = "客浴"
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), prefilled, http.StatusCreated, nil)
}

func (tc *testClient) seedSelectionOrders(caseID int64, value func(leakCanary) string, ordered, unordered int64) {
	tc.t.Helper()
	for _, id := range []int64{ordered, unordered} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/lead-days", id), store.SelectionLeadDaysInput{LeadDays: 30, Vendor: value(canaryMaterialOrder)}, http.StatusOK, nil)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selection-orders", caseID), store.SelectionOrdersInput{
		Orders: []store.SelectionOrderInput{{SelectionID: ordered, Vendor: value(canaryMaterialOrder), Note: "主浴"}}}, http.StatusCreated, nil)
	if due := tc.listedCases()[caseID].SelectionsToOrder; len(due) == 0 {
		tc.t.Fatal("the sweep needs a confirmed selection that must be ordered soon")
	}
}

func (tc *testClient) seedLeakSweepCase() *leakSweepSeed {
	tc.t.Helper()
	sigDataURL, _ := signaturePNG(tc.t)
	seed := &leakSweepSeed{
		canaries: map[leakCanary]string{
			canaryUnitCost: "271828", canaryLaterItem: "LATERITEMCANARY", canaryCaseNotes: "CASENOTESCANARY", canaryClientName: "CLIENTNAMECANARY", canaryClientTitle: "CLIENTTITLECANARY", canaryClientWords: "CLIENTWORDSCANARY", canaryWeekly: "WEEKLYCANARY", canaryWeeklyDraft: "WEEKLYDRAFTCANARY", canaryNotice: "NOTICECONTACTCANARY", canaryClientPhone: "0987650001",
			canaryCrewAPhone: "0911650002", canaryCrewBPhone: "0922650003", canaryCrewANote: "CREWANOTECANARY", canaryCrewBNote: "CREWBNOTECANARY",
			canaryCrewARequest: "CREWAREQCANARY", canaryCrewBRequest: "CREWBREQCANARY",
			canaryCrewAIssue: "CREWAISSUECANARY", canaryCrewBIssue: "CREWBISSUECANARY",
			canaryCrewAClaim: "CREWACLAIMCANARY", canaryCrewBClaim: "CREWBCLAIMCANARY",
			canaryContactNote: "CONTACTNOTECANARY", canaryContactLine: "contactlinecanary",
			canaryCrewAExpense: "CREWAEXPCANARY", canaryCrewBExpense: "CREWBEXPCANARY",
			canarySupplier: "SUPPLIERCANARY建材", canarySupplierNote: "SUPPLIERNOTECANARY",
			canaryDepositPayee: "DEPOSITPAYEECANARY", canaryDepositNote: "DEPOSITNOTECANARY",
			canaryTodo: "TODOCANARY", canaryMeasurement: "MEASURECANARY", canaryAgendaLine: "AGENDALINECANARY", canaryAgendaAnswer: "AGENDAANSWERCANARY", canaryMeetingAnswer: "MEETINGANSWERCANARY", canaryMeetingValue: "MEETINGVALUECANARY", canaryMeetingOwn: "MEETINGOWNCANARY", canaryMaterialOrder: "MATERIALORDERCANARY", canaryMaterialNote: "MATERIALNOTECANARY",
			canaryInternalDoc: "INTERNALDOCCANARY", canaryInternalNote: "INTERNALDOCNOTECANARY",
			canarySignature: strings.TrimPrefix(sigDataURL, "data:image/png;base64,"), canaryBankAccount: "BANKACCOUNTCANARY", canaryCashBalance: "577215664", canaryYearGoal: "693147180", canaryCrewAccount: "1618033988749", canaryStudioCost: "STUDIOCOSTCANARY", canaryStudioAmount: "141421356", canaryFurnishing: "FURNISHINGCANARY", canaryFurnishBudget: "17320508", canaryMessageWords: "MESSAGEWORDSCANARY",
			canaryOtherCase: "OTHERCASECANARY", canaryOtherCaseNote: "OTHERCASEEXPCANARY",
			canaryIntakeStyle: "INTAKESTYLECANARY",
			canaryIntakeNote:  "INTAKENOTECANARY",
			canaryCrewAPay:    "314159", canaryCrewBPay: "161803",
			canaryClientTodo: "ASSIGNEDTASKCANARY", canaryClientReply: "CLIENTREPLYCANARY",
			canaryClientItem: "CLIENTITEMSPECCANARY", canaryCrewAOldNote: "CREWAOLDNOTECANARY",
			canaryArrangement: "ARRANGEMENTCANARY",
			canaryItemBrand:   "ITEMBRANDCANARY",
			canaryTodoAck:     "TODOACKCANARY",
			canaryCrewAPayAck: "PAYACKACANARY", canaryCrewBPayAck: "PAYACKBCANARY",
			canaryCrewCDayRate: "99731", canaryCrewCLabor: "LABORNOTECANARY", canaryCrewADayRate: "86743",
			canaryFeedback:     "FEEDBACKCANARY",
			canaryHandover:     "HANDOVERCANARY",
			canaryInvoiceBuyer: "INVOICEBUYERCANARY", canaryOtherInvoice: "OTHERINVOICECANARY",
			canaryCrewBInsure:  "CREWBINSURECANARY",
			canaryCaseBudget:   "2468013",
			canaryClientLimit:  "2357911",
			canaryOtherNotice:  "OTHERNOTICECANARY",
			canaryAwayNote:     "AWAYNOTECANARY",
			canaryCrewCHandoff: "CREWCHANDOFFCANARY", canaryOtherHandoff: "OTHERHANDOFFCANARY",
			canaryLibraryVendor: "LIBVENDORCANARY", canaryLibraryPhone: "0933777111", canaryLibraryPrice: "3579246", canaryLibraryNote: "LIBNOTECANARY", canarySeenShop: "SEENSHOPCANARY", canarySeenPrice: "6428571", canaryShowroom: "SHOWROOMCANARY", canaryInspireNote: "INSPIRENOTECANARY", canaryInspireSource: "INSPIRESOURCECANARY",
			canaryCrewAMemo: "CREWAMEMOCANARY", canaryPhoneTalk: "PHONETALKCANARY", canaryCrewCRework: "CREWCREWORKCANARY", canaryCrewARework: "CREWAREWORKCANARY",
			canaryProposal: "PROPOSALCANARY", canaryProposalNote: "PROPOSALNOTECANARY",
			canaryContract:  "CONTRACTCANARY",
			canaryAgreement: "AGREEMENTCANARY", canaryManualFee: "MANUALFEECANARY",
			canaryNeed: "NEEDCANARY", canaryNeedSource: "NEEDSOURCECANARY",
			canaryOutlet: "OUTLETCANARY", canaryOutletNote: "OUTLETNOTECANARY", canaryCabinet: "CABINETCANARY", canaryCabinetNote: "CABINETNOTECANARY", canaryLight: "LIGHTCANARY", canaryLightNote: "LIGHTNOTECANARY", canaryDoor: "DOORCANARY", canaryDoorNote: "DOORNOTECANARY", canaryAircon: "AIRCONCANARY", canaryAirconNote: "AIRCONNOTECANARY",
			canarySurface: "SURFACECANARY", canarySurfaceOwn: "SURFACEOWNCANARY", canarySurfaceElse: "SURFACEELSECANARY",
			canaryRecheckA: "RECHECKACANARY", canaryRecheckElse: "RECHECKELSECANARY",
			canaryEstimate: "ESTIMATECANARY", canaryEstimateOff: "7391642", canaryRoom: "ROOMCANARY", canaryExclusion: "EXCLUSIONCANARY",
			canarySelection: "SELECTIONSPECCANARY", canarySelectionElse: "SELECTIONELSECANARY",
			canaryPriceDelta: "4682193", canaryPickComment: "PICKCOMMENTCANARY", canaryFamily: "FAMILYCANARY", canaryFamilyOpen: "FAMILYOPENCANARY", canaryDesignStep: "DESIGNSTEPCANARY",
			canaryCrewAPhotos: "CREWAPHOTOLISTCANARY", canaryCrewBPhotos: "CREWBPHOTOLISTCANARY", canaryPhotosReason: "PHOTOSREASONCANARY",
			canaryDrawingMemo: "DRAWINGMEMOCANARY", canaryRevisionA: "REVISIONACANARY", canaryRevisionB: "REVISIONBCANARY", canaryRevisionQuiet: "REVISIONQUIETCANARY",
			canaryDrawingSeenA: "DRAWINGSEENACANARY", canaryDrawingSeenB: "DRAWINGSEENBCANARY",
			canaryStandardA: "STANDARDACANARY", canaryStandardB: "STANDARDBCANARY", canaryStandardList: "STANDARDLISTCANARY",
			canaryPriceNote: "PRICENOTECANARY", canaryCrewAQuoted: "CREWAQUOTEDCANARY", canaryCrewBQuoted: "CREWBQUOTEDCANARY", canaryCrewBPrice: "8675309",
			canaryWorkOrderA: "WORKORDERACANARY", canaryClaimReasonA: "CLAIMREASONACANARY", canaryWorkOrderB: "WORKORDERBCANARY", canaryQuestionedB: "QUESTIONEDBCANARY", canaryPlanNote: "PLANNOTECANARY", canaryDimension: "DIMENSIONCANARY", canaryOwnLog: "OWNLOGCANARY",
		},
		links:  map[store.ShareKind]string{},
		tokens: map[string]store.ShareKind{},
	}
	value := func(canary leakCanary) string { return seed.canaries[canary] }
	client := tc.anonymous()

	tc.do(http.MethodPut, "/api/studio", map[string]any{
		"name": "林設計", "phone": "0225550000", "bankName": "台灣銀行", "bankAccount": value(canaryBankAccount), "accountName": "林設計",
		"targetMarginPercent": 37, "issuesInvoices": true, "messageStyle": map[string]any{"client": map[string]any{"closing": value(canaryMessageWords)}},
	}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/cash-balance", map[string]any{"amount": json.Number(value(canaryCashBalance))}, http.StatusOK, nil)
	tc.do(http.MethodPut, "/api/year-goal", map[string]any{"amount": json.Number(value(canaryYearGoal))}, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/studio-costs", map[string]any{
		"name": value(canaryStudioCost), "amount": json.Number(value(canaryStudioAmount)), "day": 1, "everyMonths": 1, "fromMonth": "2026-11", "lastMonth": "",
	}, http.StatusCreated, nil)

	var c store.CaseWithSummary
	tc.do(http.MethodPost, "/api/cases", map[string]any{
		"name": "陳宅", "clientName": value(canaryClientName), "clientPhone": value(canaryClientPhone), "address": "台北市信義區",
		"notes": value(canaryCaseNotes), "siteRules": "垃圾每日清運", "startOn": "2026-12-01", "finishOn": "2027-02-28",
		"budget": json.Number(value(canaryCaseBudget)),
	}, http.StatusCreated, &c)
	caseID := c.ID
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/client-limit", caseID), map[string]any{"limit": json.Number(value(canaryClientLimit))}, http.StatusOK, nil)
	tc.postpone(caseID, "try", laterLine("later", "木作", value(canaryLaterItem), 0, 271828))
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/client-cover", caseID), store.ClientCoverInput{Title: value(canaryClientTitle), Words: value(canaryClientWords)}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/invoice-info", caseID), store.InvoiceInfoInput{BuyerType: store.InvoiceBuyerCompany, BuyerName: value(canaryInvoiceBuyer), TaxID: "22099131"}, http.StatusOK, nil)

	var quote store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &quote)
	costed := item("水電", "全室配線", "式", 1000, 400000)
	costed["unitCost"], costed["space"], costed["outletKind"], costed["outletCount"] = 271828, value(canaryRoom), "雙插", 12
	costed["usualPrice"], costed["usualCost"] = 414213, 314159
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", quote.ID), map[string]any{"items": []map[string]any{costed, cabinetItem("系統櫃 高櫃", 8, 240)}}, http.StatusOK, &quote)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", quote.ID), nil, http.StatusOK, &quote)
	tc.remindQuote(quote.ID, http.StatusOK)
	client.do(http.MethodPost, "/api/share/"+quote.ShareToken+"/confirm", map[string]string{"name": "陳小姐", "signature": sigDataURL}, http.StatusOK, nil)
	seed.link(store.ShareQuote, quote.ShareToken)

	var order store.ChangeOrder
	changed := item("木作", "追加層板", "式", 1000, 30000)
	changed["unitCost"], changed["usualPrice"], changed["usualCost"] = 271828, 41421, 314159
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/change-orders", caseID), map[string]any{"title": "追加層板", "items": []map[string]any{changed}}, http.StatusCreated, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/send", order.ID), nil, http.StatusOK, &order)
	tc.do(http.MethodPost, fmt.Sprintf("/api/change-orders/%d/reminded", order.ID), nil, http.StatusOK, nil)
	seed.link(store.ShareChangeOrder, order.ShareToken)

	milestones := tc.setMilestones(caseID, 300000, 100000, 62000)
	tc.do(http.MethodPost, fmt.Sprintf("/api/payments/%d/paid", milestones[0].ID), store.PaymentInput{PaidAmount: 300000, PaidOn: "2026-11-28", ReceiptNo: "AB-1"}, http.StatusOK, nil)
	requested := tc.requestPayment(milestones[1].ID)
	tc.remindPayment(milestones[1].ID, http.StatusOK)
	seed.link(store.SharePayment, requested.ShareToken)

	receipt := tc.uploadPhoto(caseID)
	seed.receiptPhoto = receipt.ID
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "甲師傅", Trade: "水電", Amount: 50000, Note: value(canaryCrewAExpense), PhotoIDs: []int64{receipt.ID}})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "乙師傅", Trade: "木作", Amount: 70000, Note: value(canaryCrewBExpense)})
	tc.addExpense(caseID, store.ExpenseInput{SpentOn: "2026-11-29", Payee: value(canarySupplier), Trade: "木作", Amount: 20000, Note: value(canarySupplierNote), Paid: true, PaidOn: "2026-11-29"})
	tc.addDeposit(caseID, map[string]any{"payee": value(canaryDepositPayee), "amount": 30000, "paidOn": "2026-11-20", "expectedRefundOn": "2027-03-31", "note": value(canaryDepositNote)})
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: value(canaryTodo), DueOn: "2026-12-05"}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/material-orders", caseID), store.MaterialOrderInput{Item: "霧面灰地磚", Vendor: value(canaryMaterialOrder), Note: value(canaryMaterialNote), Trade: "水電", ExpectedOn: "2027-01-05"}, http.StatusCreated, nil)
	tc.addAgendaLine(caseID, value(canaryAgendaLine))
	tc.answerAgenda(caseID, value(canaryAgendaLine), store.AgendaTalked, value(canaryAgendaAnswer))
	own := tc.addFirstMeetingQuestion(value(canaryMeetingOwn))
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: fmt.Sprintf("own:%d", own.ID), Note: value(canaryMeetingAnswer)})
	tc.answerFirstMeeting(caseID, store.FirstMeetingAnswer{Key: "budget", Value: value(canaryMeetingValue), Note: value(canaryMeetingAnswer)})
	tc.applyFirstMeeting(caseID, store.FirstMeetingApplyInput{})
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/measurements", caseID), measurementsRequest{Items: []store.MeasurementInput{{Name: "客廳", LengthCm: 500, WidthCm: 400, HeightCm: 280, Note: value(canaryMeasurement), Openings: []store.MeasurementOpeningInput{{Kind: store.OpeningWindow, WidthCm: 180, HeightCm: 120, Count: 1}}}}}, http.StatusOK, nil)

	sitePhoto := tc.uploadPhoto(caseID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-01", Summary: "拆除完成", PhotoIDs: []int64{sitePhoto.ID}}, http.StatusCreated, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-logs", caseID), store.SiteLogInput{LogDate: "2026-12-02", Summary: value(canaryOwnLog), OnlyMe: new(true)}, http.StatusCreated, nil)
	tc.measurePhoto(caseID, "sweep", store.PhotoDimensionsInput{PhotoID: sitePhoto.ID, Lines: []store.DimensionLine{dimension("a", value(canaryDimension), 180)}}, http.StatusOK)
	seed.weeklyPhoto = tc.uploadPhoto(caseID).ID
	tc.sendWeekly(caseID, store.WeeklyReportInput{Words: value(canaryWeekly), Done: value(canaryWeekly), Photos: weeklyPhotos(seed.weeklyPhoto)}, http.StatusOK)
	mistaken := tc.sendWeekly(caseID, store.WeeklyReportInput{Words: value(canaryWeeklyDraft)}, http.StatusOK)
	tc.do(http.MethodDelete, fmt.Sprintf("/api/weekly-reports/%d", mistaken.Sent[0].ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections", caseID), store.SelectionInput{Location: "客廳", Item: "地板", Spec: "超耐磨木地板"}, http.StatusCreated, nil)
	tc.seedSelectionFromLibrary(caseID, value)
	addSelection := func(selection store.SelectionInput) int64 {
		photo := tc.uploadPhoto(caseID)
		selection.PhotoIDs = []int64{photo.ID}
		tc.addSelection(caseID, selection)
		return photo.ID
	}
	faucetPhoto := tc.uploadPhoto(caseID)
	seed.selectionPhoto = faucetPhoto.ID
	faucet := tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "面盆龍頭", Spec: value(canarySelection), Trade: "水電工程", PhotoIDs: []int64{faucetPhoto.ID}, PriceDelta: canaryAmount(value(canaryPriceDelta))})
	seenPrice, err := strconv.ParseInt(value(canarySeenPrice), 10, 64)
	if err != nil {
		tc.t.Fatal(err)
	}
	tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/seen", faucet.ID), store.SelectionSeenInput{Spec: faucet.Spec, SelectionSeen: store.SelectionSeen{Vendor: value(canarySeenShop), Price: seenPrice, Unit: "組"}}, http.StatusOK, nil)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/showroom-trip", caseID), store.ShowroomTrip{Day: "2026-12-20", Stops: []string{value(canaryShowroom)}, Items: []store.ShowroomItem{{Location: "主浴", Item: "面盆龍頭", Stop: value(canaryShowroom)}}}, http.StatusOK, nil)
	seed.otherSelectionPhoto = addSelection(store.SelectionInput{Location: "主臥", Item: "木皮", Spec: value(canarySelectionElse), Note: value(canarySelectionElse), Trade: "木作"})
	var appointment store.Appointment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/appointments", caseID), store.AppointmentInput{StartsOn: "2026-12-20", StartsAt: "10:00", Title: "水電驗收", Place: "現場"}, http.StatusCreated, &appointment)
	seed.appointmentID = appointment.ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-steps", caseID), store.DesignStepInput{Name: value(canaryDesignStep), DueOn: "2026-12-10"}, http.StatusCreated, nil)

	drawing := tc.uploadDocument(caseID, map[string]string{"title": "平面圖", "category": "drawing"}, "application/pdf", "%PDF-1.4 plan", http.StatusCreated)
	internal := tc.uploadDocument(caseID, map[string]string{"title": value(canaryInternalDoc), "category": "contract", "note": value(canaryInternalNote), "clientVisible": "false"}, "application/pdf", "%PDF-1.4 internal", http.StatusCreated)
	seed.internalDoc = internal.ID

	tc.do(http.MethodPut, "/api/work-standards", workStandardsRequest{Lists: []store.WorkStandardListInput{{Trade: "水電", Lines: []string{value(canaryStandardList)}}}}, http.StatusOK, nil)
	var crewA, crewB store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "水電", CrewName: "甲師傅", CrewPhone: value(canaryCrewAPhone), StartsOn: "2026-12-14", EndsOn: "2026-12-18", Note: value(canaryCrewAOldNote), PhotoList: []string{value(canaryCrewAPhotos)}, Standards: []string{value(canaryStandardA)}, AgreedPay: canaryAmount(value(canaryCrewAPay))}, http.StatusCreated, &crewA)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "木作", CrewName: "乙師傅", CrewPhone: value(canaryCrewBPhone), StartsOn: "2026-12-19", EndsOn: "2026-12-24", Note: value(canaryCrewBNote), PhotoList: []string{value(canaryCrewBPhotos)}, Standards: []string{value(canaryStandardB)}, AgreedPay: canaryAmount(value(canaryCrewBPay))}, http.StatusCreated, &crewB)
	var linkA, linkB shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", crewA.ID), nil, http.StatusOK, &linkA)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", crewB.ID), nil, http.StatusOK, &linkB)
	seed.link(store.ShareCrew, linkA.Token)
	seed.crewAVisit, seed.crewBVisit = crewA.ID, crewB.ID
	tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d/crew-memo", crewA.ID), store.CrewMemoInput{Memo: value(canaryCrewAMemo)}, http.StatusOK, nil)
	tc.do(http.MethodPost, "/api/phone-agreements", store.PhoneAgreementInput{PhoneAgreementPlace: store.PhoneAgreementPlace{VisitID: crewA.ID}, Kind: store.AgreedPrice, Text: value(canaryPhoneTalk)}, http.StatusCreated, nil)
	seed.tokens[linkB.Token] = store.ShareCrew
	var crewAView shareView
	client.do(http.MethodPost, "/api/share/"+linkA.Token+"/crew-requests", map[string]any{"name": "甲師傅", "item": value(canaryCrewARequest), "quantity": "3 支"}, http.StatusCreated, &crewAView)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-requests/%d/line-sent", crewAView.Crew.Requests[0].ID), nil, http.StatusOK, nil)
	var crewBPhoto store.Photo
	client.uploadPhotoTo("/api/share/"+linkB.Token+"/crew-request-photos", http.StatusCreated, &crewBPhoto)
	seed.crewBPhoto = crewBPhoto.ID
	client.do(http.MethodPost, "/api/share/"+linkB.Token+"/crew-requests", map[string]any{"name": "乙師傅", "item": value(canaryCrewBRequest), "photoIds": []int64{crewBPhoto.ID}}, http.StatusCreated, nil)
	client.do(http.MethodPost, "/api/share/"+linkA.Token+"/crew-issues", store.CrewIssueInput{Name: "甲師傅", Description: value(canaryCrewAIssue), Waiting: true}, http.StatusCreated, &crewAView)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-issues/%d/reply", crewAView.Crew.Issues[0].ID), store.CrewIssueReplyInput{Reply: "照圖面做"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-issues/%d/line-sent", crewAView.Crew.Issues[0].ID), nil, http.StatusOK, nil)
	seed.crewAItemPhoto = uploadedPhotoID(client, fmt.Sprintf("/api/share/%s/photo-items/%d/photos", linkA.Token, crewA.PhotoItems[0].ID))
	seed.crewBItemPhoto = uploadedPhotoID(client, fmt.Sprintf("/api/share/%s/photo-items/%d/photos", linkB.Token, crewB.PhotoItems[0].ID))
	seed.crewBIssuePhoto = uploadedPhotoID(client, "/api/share/"+linkB.Token+"/crew-issue-photos")
	var crewBView shareView
	client.do(http.MethodPost, "/api/share/"+linkB.Token+"/crew-issues", store.CrewIssueInput{Name: "乙師傅", Description: value(canaryCrewBIssue), PhotoIDs: []int64{seed.crewBIssuePhoto}}, http.StatusCreated, &crewBView)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-issues/%d/change-order", crewBView.Crew.Issues[0].ID), nil, http.StatusOK, nil)
	seed.pairedPhoto = uploadedPhotoID(client, "/api/share/"+linkB.Token+"/crew-photos")
	seed.crewDonePhoto = uploadedPhotoID(client, "/api/share/"+linkB.Token+"/crew-photos")
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/before-after", caseID), store.BeforeAfterPairInput{Space: "客廳", BeforePhotoID: sitePhoto.ID, AfterPhotoID: seed.pairedPhoto}, http.StatusCreated, nil)
	client.do(http.MethodPost, "/api/share/"+linkA.Token+"/crew-claims", map[string]any{"name": "甲師傅", "amount": 12000, "description": value(canaryCrewAClaim)}, http.StatusCreated, nil)
	lessRecorded := client.claimPay(linkA.Token, 700)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-claims/%d/record", lessRecorded.ID), map[string]any{"amount": 600, "spentOn": "2026-12-01", "adjustReason": value(canaryClaimReasonA)}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+linkB.Token+"/crew-claims", map[string]any{"name": "乙師傅", "amount": 9000, "description": value(canaryCrewBClaim)}, http.StatusCreated, nil)
	client.do(http.MethodPost, "/api/share/"+linkA.Token+"/pay-ack", map[string]any{"name": value(canaryCrewAPayAck), "amount": *canaryAmount(value(canaryCrewAPay))}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+linkB.Token+"/pay-ack", map[string]any{"name": value(canaryCrewBPayAck), "amount": *canaryAmount(value(canaryCrewBPay))}, http.StatusOK, nil)
	orderA, orderB := workOrder(*canaryAmount(value(canaryCrewAPay))), workOrder(*canaryAmount(value(canaryCrewBPay)))
	orderA.Note, orderB.Note = value(canaryWorkOrderA), value(canaryWorkOrderB)
	orderA = inStages(orderA, 30, 70)
	sentA, sentB := tc.saveWorkOrder(crewA.ID, orderA, http.StatusOK).WorkOrders[0].ID, tc.saveWorkOrder(crewB.ID, orderB, http.StatusOK).WorkOrders[0].ID
	client.answerWorkOrder(linkA.Token, sentA, "confirm", map[string]string{"name": value(canaryCrewAPayAck)}, http.StatusOK)
	client.answerWorkOrder(linkB.Token, sentB, "object", map[string]string{"name": "乙師傅", "reason": value(canaryQuestionedB)}, http.StatusOK)

	tc.seedDrawingRevisions(caseID, linkA.Token, linkB.Token, seed, func() {
		changed := crewA.CrewAssignmentInput
		changed.Note, changed.Standards = value(canaryCrewANote), []string{value(canaryStandardA), "收邊先問我"}
		tc.do(http.MethodPut, fmt.Sprintf("/api/schedule/%d", crewA.ID), changed, http.StatusOK, nil)
	})

	var crewC store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "泥作", CrewName: "丙師傅", StartsOn: "2026-11-25", EndsOn: "2026-12-05", PhotoList: []string{"試水水位"}, DayRate: canaryAmount(value(canaryCrewCDayRate))}, http.StatusCreated, &crewC)
	var linkC shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/link", crewC.ID), nil, http.StatusOK, &linkC)
	seed.tokens[linkC.Token] = store.ShareCrew
	client.do(http.MethodPost, "/api/share/"+linkC.Token+"/labor-days", map[string]any{"name": "丙師傅", "workOn": "2026-12-01", "workers": 2, "note": value(canaryCrewCLabor)}, http.StatusOK, nil)
	seed.handoffPhoto = uploadedPhotoID(client, "/api/share/"+linkC.Token+"/crew-photos")
	client.do(http.MethodPost, "/api/share/"+linkC.Token+"/done", map[string]any{"name": "丙師傅", "handoffNote": value(canaryCrewCHandoff), "handoffPhotoIds": []int64{seed.handoffPhoto}, "photosMissingReason": value(canaryPhotosReason)}, http.StatusOK, nil)
	seed.reworkPhoto = tc.uploadPhoto(caseID).ID
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", crewC.ID), store.CrewReworkInput{Note: value(canaryCrewCRework), PhotoIDs: []int64{seed.reworkPhoto}}, http.StatusOK, nil)

	var crewADayLabor store.CrewAssignment
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/schedule", caseID), store.CrewAssignmentInput{Trade: "泥作", CrewName: "甲師傅", StartsOn: "2026-11-30", EndsOn: "2026-12-03", DayRate: canaryAmount(value(canaryCrewADayRate))}, http.StatusCreated, &crewADayLabor)
	seed.crewADayLabor, seed.crewCVisit = crewADayLabor.ID, crewC.ID
	seed.crewAFinished = tc.assign(caseID, store.CrewAssignmentInput{Trade: "拆除", CrewName: "甲師傅", StartsOn: "2026-11-28", EndsOn: "2026-11-29"})
	finishedToken := tc.assignmentLink(seed.crewAFinished)
	seed.tokens[finishedToken] = store.ShareCrew
	tc.anonymous().do(http.MethodPost, "/api/share/"+finishedToken+"/done", map[string]any{"name": "甲師傅"}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/rework", seed.crewAFinished), store.CrewReworkInput{Note: value(canaryCrewARework)}, http.StatusOK, nil)

	outlet := tc.punchItem(caseID, store.PunchItemInput{Location: "主臥", Description: "插座面板歪斜", Trade: "水電"})
	paint := tc.punchItem(caseID, store.PunchItemInput{Location: "客廳", Description: "牆面補漆", Trade: "油漆", PhotoIDs: []int64{tc.uploadPhoto(caseID).ID}, Mark: &store.PunchMark{X: 0.5, Y: 0.5}})
	for _, returned := range []store.PunchRecheckInput{{ItemID: outlet.ID, Note: value(canaryRecheckA)}, {ItemID: paint.ID, Note: value(canaryRecheckElse)}} {
		tc.recordQuick(caseID, store.QuickRecordInput{Key: fmt.Sprintf("%s%d", quickKey, returned.ItemID), PunchRecheck: &returned}, http.StatusOK)
	}
	dispatch := tc.dispatchPunch(caseID, "油漆")
	if dispatch.Kind != store.SharePunch {
		tc.t.Fatalf("punch dispatch without a crew link made %q", dispatch.Kind)
	}
	seed.link(store.SharePunch, dispatch.Token)

	var contactA, contactB store.CrewContact
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "甲師傅", Trades: []string{"水電"}, Phone: value(canaryCrewAPhone), LineID: value(canaryContactLine), Note: value(canaryContactNote)}, http.StatusCreated, &contactA)
	tc.do(http.MethodPost, "/api/crew-contacts", store.CrewContactInput{Name: "乙師傅", Trades: []string{"木作"}, Phone: value(canaryCrewBPhone), Note: value(canaryContactNote)}, http.StatusCreated, &contactB)
	for _, contact := range []store.CrewContact{contactA, contactB} {
		tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d/bank-account", contact.ID), store.CrewBankAccount{BankCode: "822", AccountNo: value(canaryCrewAccount), Holder: value(canaryCrewAccount)}, http.StatusOK, nil)
	}
	var statement shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", contactA.ID), nil, http.StatusOK, &statement)
	seed.link(store.ShareCrewStatement, statement.Token)
	var statementB shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/statement-link", contactB.ID), nil, http.StatusOK, &statementB)
	seed.tokens[statementB.Token] = store.ShareCrewStatement
	var schedule, scheduleB shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contactA.ID), nil, http.StatusOK, &schedule)
	seed.link(store.ShareCrewSchedule, schedule.Token)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-contacts/%d/schedule-link", contactB.ID), nil, http.StatusOK, &scheduleB)
	seed.tokens[scheduleB.Token] = store.ShareCrewSchedule
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-contacts/%d/insurance", contactB.ID), store.CrewInsuranceInput{ExpiresOn: "2027-05-01", Note: value(canaryCrewBInsure)}, http.StatusOK, nil)

	tc.seedCrewPrices(caseID, contactA.ID, contactB.ID, seed)
	tc.seedVisitAsk(caseID, contactA.ID, seed)

	var meeting store.MeetingNote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/meetings", caseID), store.MeetingInput{HeldOn: "2026-11-25", Title: "第一次會議", Attendees: "陳小姐", Body: "確認動線"}, http.StatusCreated, &meeting)
	tc.do(http.MethodPost, fmt.Sprintf("/api/meetings/%d/send", meeting.ID), nil, http.StatusOK, &meeting)
	tc.remindMeeting(meeting.ID, http.StatusOK)
	seed.link(store.ShareMeeting, meeting.ShareToken)
	tc.anonymous().ask(meeting.ShareToken, "櫃子是做到頂嗎？", http.StatusCreated)

	var manualFee store.PaymentMilestone
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/design-fees", caseID), store.MilestoneInput{Name: value(canaryManualFee), Amount: 3000}, http.StatusCreated, &manualFee)
	signed := tc.sentAgreement(caseID, agreementInput(creditPercent(50), func(input *store.DesignAgreementInput) { input.Terms = value(canaryAgreement) }))
	tc.do(http.MethodPost, fmt.Sprintf("/api/design-agreements/%d/reminded", signed.ID), nil, http.StatusOK, nil)
	tc.signAgreement(signed.ShareToken, http.StatusOK)
	seed.tokens[signed.ShareToken] = store.ShareDesignAgreement
	waiting := tc.sentAgreement(caseID, agreementInput(func(input *store.DesignAgreementInput) { input.Terms = value(canaryAgreement) }))
	client.do(http.MethodPost, "/api/share/"+waiting.ShareToken+"/requests", map[string]string{"description": "可以分四期付嗎？", "name": "陳小姐"}, http.StatusCreated, nil)
	seed.link(store.ShareDesignAgreement, waiting.ShareToken)

	contract := tc.startContract(caseID)
	clauses := contractInput(0)
	clauses.Clauses[0].Body = value(canaryContract)
	tc.editContract(contract.ID, clauses, http.StatusOK)
	contract = tc.contractAction(contract.ID, "send", http.StatusOK)
	tc.contractAction(contract.ID, "reminded", http.StatusOK)
	client.do(http.MethodPost, "/api/share/"+contract.ShareToken+"/requests", map[string]string{"description": "保固怎麼算？", "name": "陳小姐"}, http.StatusCreated, nil)
	tc.signAgreement(contract.ShareToken, http.StatusOK)
	seed.tokens[contract.ShareToken] = store.ShareConstructionContract
	seed.link(store.ShareConstructionContract, tc.contractAction(tc.startContract(caseID).ID, "send", http.StatusOK).ShareToken)

	estimate := estimateInput(manualLine("水電", 300000, 400000), store.EstimateLine{Name: "冷氣", Low: *canaryAmount(value(canaryEstimateOff)), High: *canaryAmount(value(canaryEstimateOff)), Basis: store.EstimateManual})
	estimate.Raises = value(canaryEstimate)
	seed.link(store.ShareEstimate, tc.sentEstimate(caseID, estimate).ShareToken)

	needs := tc.sentNeeds(caseID, store.NeedInput{Space: "客廳", Text: value(canaryNeed), Priority: store.NeedMust, SourceKey: value(canaryNeedSource)}, needInput("主臥", "更衣室", store.NeedWant))
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/needs/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmNeeds(needs, store.NeedsReply{Added: []store.NeedAddition{{Space: "陽台", Text: "曬衣桿", Priority: store.NeedMust}}}, http.StatusOK)
	tc.setNeedStatus(tc.needNamed(caseID, "更衣室").ID, store.NeedStatusInput{Status: store.NeedSkipped, Reason: "坪數不夠"}, http.StatusOK)
	tc.setNeedStatus(tc.needNamed(caseID, value(canaryNeed)).ID, store.NeedStatusInput{Status: store.NeedPlanned}, http.StatusOK)
	seed.link(store.ShareNeeds, needs)

	outlets := tc.sentOutlets(caseID, outletSpec("客廳", "雙插", 2, 30, value(canaryOutlet)))
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/outlets/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmOutlets(outlets, store.OutletsReply{Notes: []store.ListNoteInput{{ID: tc.outlets(caseID).Outlets[0].ID, Note: value(canaryOutletNote)}},
		Added: []store.OutletAddition{{Space: "陽台", Purpose: "洗衣機旁"}}}, http.StatusOK)
	seed.link(store.ShareOutlets, outlets)

	shoes := cabinetSpec("玄關", value(canaryCabinet), 120)
	shoes.Holds = store.HoldsShoes
	cabinets := tc.sentCabinets(caseID, shoes)
	tc.saveBelongings(caseID, store.Belongings{"adultHanging": 80}, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/cabinets/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmCabinets(cabinets, store.CabinetsReply{Notes: []store.ListNoteInput{{ID: tc.cabinets(caseID).Cabinets[0].ID, Note: value(canaryCabinetNote)}},
		Added: []store.CabinetAddition{{Space: "陽台", Name: "放清潔用品的櫃子"}}}, http.StatusOK)
	seed.link(store.ShareCabinets, cabinets)

	light := lightSpec("客廳", "嵌燈", 6, 9)
	light.Purpose = value(canaryLight)
	lights := tc.sentLights(caseID, light)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/lights/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmLights(lights, store.LightsReply{Notes: []store.ListNoteInput{{ID: tc.lights(caseID).Lights[0].ID, Note: value(canaryLightNote)}},
		Added: []store.LightAddition{{Space: "陽台", Purpose: "晾衣服"}}}, http.StatusOK)
	seed.link(store.ShareLights, lights)
	door := doorSpec("主臥", "房間門", 90)
	door.Place = value(canaryDoor)
	doors := tc.sentDoors(caseID, door)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/doors/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmDoors(doors, store.DoorsReply{Notes: []store.ListNoteInput{{ID: tc.doors(caseID).Doors[0].ID, Note: value(canaryDoorNote)}},
		Added: []store.DoorAddition{{Space: "廚房", Place: "想加拉門"}}}, http.StatusOK)
	seed.link(store.ShareDoors, doors)
	aircon := airconSpec("主臥", 3600)
	aircon.Place = value(canaryAircon)
	aircons := tc.sentAircons(caseID, aircon)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/aircons/reminded", caseID), nil, http.StatusOK, nil)
	tc.confirmAircons(aircons, store.AirconsReply{Notes: []store.ListNoteInput{{ID: tc.aircons(caseID).Aircons[0].ID, Note: value(canaryAirconNote)}},
		Added: []store.AirconAddition{{Space: "書房", Place: "想加一台"}}}, http.StatusOK)
	seed.link(store.ShareAircons, aircons)

	inspiration := tc.newInspiration("leak sweep", store.InspirationBatchInput{Room: "living", Styles: []string{"japanese"}, Note: value(canaryInspireNote), Source: value(canaryInspireSource)})
	seed.inspirationPhoto = inspiration.ID
	tc.saveFirstMeetingPhotos(caseID, store.FirstMeetingPhotosInput{Photos: []store.FirstMeetingPhoto{{InspirationID: inspiration.ID, Reaction: store.ProposalLiked}}})
	seed.proposalPhoto = tc.proposalItemsFromInspirations(caseID, inspiration.ID)[0].PhotoID
	proposal := tc.sentProposal(caseID, store.ProposalInput{Title: "客廳風格", DesignerNote: value(canaryProposalNote), Options: []store.ProposalOptionInput{
		{Name: "木質", Sections: []store.ProposalSectionInput{{Name: "客廳", Items: []store.ProposalItemInput{{PhotoID: seed.proposalPhoto, Title: value(canaryProposal)}}}}},
	}})
	tc.proposalAction(proposal.ID, "reminded", http.StatusOK)
	client.do(http.MethodPost, "/api/share/"+proposal.ShareToken+"/proposal-opinion", store.ProposalOpinionInput{Member: "太太", Liked: []int64{proposal.Options[0].ID}, Comment: value(canaryFamily)}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+proposal.ShareToken+"/proposal-reply", store.ProposalReplyInput{Name: "陳小姐", OptionID: proposal.Options[0].ID}, http.StatusOK, nil)
	seed.link(store.ShareProposal, proposal.ShareToken)

	var link shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", caseID), nil, http.StatusOK, &link)
	seed.link(store.ShareProgress, link.Token)
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/move-in", caseID), store.MoveInShownInput{Shown: true}, http.StatusOK, nil)
	threeDays := 3
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/move-in/arrangements", caseID), store.ArrangementInput{Name: value(canaryArrangement), DaysBefore: &threeDays}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: value(canaryClientTodo), DueOn: "2026-12-05", ForClient: true}, http.StatusCreated, nil)
	var answered store.Todo
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/todos", caseID), store.TodoInput{Title: "業主已回覆的待辦", ForClient: true}, http.StatusCreated, &answered)
	seed.todoPhoto = uploadedPhotoID(client, "/api/share/"+link.Token+"/photos")
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/todos/%d/done", link.Token, answered.ID),
		store.ClientTodoDoneInput{Name: "陳小姐", Reply: value(canaryClientReply), PhotoIDs: []int64{seed.todoPhoto}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/todos/%d/ack", answered.ID), store.TodoAckInput{Note: value(canaryTodoAck)}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/client-items", caseID), store.ClientItemInput{Name: "嵌燈", Quantity: 6, SpecNote: value(canaryClientItem), NeededBy: "2026-12-05"}, http.StatusCreated, nil)
	furnishings := fmt.Sprintf("/api/cases/%d/furnishings", caseID)
	budget, _ := strconv.ParseInt(value(canaryFurnishBudget), 10, 64)
	tc.do(http.MethodPut, furnishings, store.FurnishingInput{FurnishingRef: store.FurnishingRef{Space: "客廳", Name: value(canaryFurnishing)}, Budget: budget}, http.StatusOK, nil)
	tc.do(http.MethodPut, furnishings, store.FurnishingInput{FurnishingRef: store.FurnishingRef{Space: "主臥", Name: "床墊"}, ClientBuys: true, Budget: budget}, http.StatusOK, nil)
	fridge := tc.askedSizes(caseID, "冰箱")[0]
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/client-items/%d/size", link.Token, fridge.ID), store.ClientItemSizeReplyInput{ClientItemSpec: store.ClientItemSpec{
		Plan: store.ClientItemKeep, BrandModel: value(canaryItemBrand), WidthMm: 685, DepthMm: 700, HeightMm: 1800, Voltage: store.ClientItemVoltage110}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selections-link", caseID), nil, http.StatusOK, &link)
	picked := tc.waitingSelections(caseID)
	tc.saySelectionOpinion(link.Token, picked[0], "太太", value(canaryFamily))
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", confirmRequest{Name: value(canarySelectionElse), Choices: picked, Seen: tc.seenSelections(link.Token), Replies: []store.SelectionReply{{SelectionID: faucet.ID, Comment: value(canaryPickComment)}}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/selection-change-order", caseID), store.SelectionChangeOrderInput{SelectionIDs: []int64{faucet.ID}}, http.StatusOK, nil)
	asked := tc.crewPrices(caseID)[0]
	tc.do(http.MethodPut, fmt.Sprintf("/api/crew-price-requests/%d/quantities", asked.ID), store.CrewPriceQuantitiesInput{Lines: []store.CrewPriceQuantity{{ID: 1, Unit: "個", QuantityMilli: 1000, SelectionID: &faucet.ID}}}, http.StatusOK, nil)
	unordered := picked[slices.IndexFunc(picked, func(id int64) bool { return id != faucet.ID })]
	tc.do(http.MethodPut, fmt.Sprintf("/api/selections/%d/trade", unordered), store.SelectionTradeInput{Trade: "水電"}, http.StatusOK, nil)
	carpentry := slices.Max(picked)
	tc.saveSurfaces(caseID, http.StatusOK,
		surfaceOf("主浴", store.SurfaceWall, store.SurfaceFinishSpec{Part: value(canarySurface), WidthCm: 200, HeightCm: 240, SelectionID: unordered, WastePercent: 10}),
		surfaceOf("主臥", store.SurfaceWall, store.SurfaceFinishSpec{Material: value(canarySurfaceOwn)}, store.SurfaceFinishSpec{Part: value(canarySurfaceElse), WidthCm: 300, HeightCm: 240, SelectionID: carpentry}))
	tc.seedSelectionOrders(caseID, value, faucet.ID, unordered)
	disliked := tc.addSelection(caseID, store.SelectionInput{Location: "主浴", Item: "鏡櫃", Spec: value(canarySelectionElse), Trade: "水電", PriceDelta: canaryAmount(value(canaryPriceDelta))})
	client.do(http.MethodPost, "/api/share/"+link.Token+"/confirm", confirmRequest{Name: "陳小姐", Seen: tc.seenSelections(link.Token), Replies: []store.SelectionReply{{SelectionID: disliked.ID, None: true, Comment: value(canaryPickComment)}}}, http.StatusOK, nil)
	seed.draftSelectionPhoto = addSelection(store.SelectionInput{Location: "客浴", Item: "花灑", Spec: value(canarySelectionElse), Note: value(canarySelectionElse), Trade: "水電"})
	tc.remindSelections(caseID, http.StatusOK)
	tc.saySelectionOpinion(link.Token, tc.waitingSelections(caseID)[0], "先生", value(canaryFamilyOpen))
	seed.link(store.ShareSelections, link.Token)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/acceptance-link", caseID), nil, http.StatusOK, &link)
	seed.link(store.ShareAcceptance, link.Token)
	tc.savePlanImage(drawing.ID, 1, "image/png", planPNG, http.StatusOK)
	tc.pin(drawing, note(value(canaryPlanNote)), http.StatusCreated)
	tc.pin(drawing, at(store.PlanPhoto, sitePhoto.ID), http.StatusCreated)
	tc.pin(drawing, at(store.PlanOutlet, tc.outlets(caseID).Outlets[0].ID), http.StatusCreated)
	tc.pin(drawing, at(store.PlanCabinet, tc.cabinets(caseID).Cabinets[0].ID), http.StatusCreated)
	tc.pin(drawing, at(store.PlanPunch, paint.ID), http.StatusCreated)
	tc.pin(drawing, at(store.PlanSelection, faucet.ID), http.StatusCreated)
	tc.pin(drawing, at(store.PlanSelection, carpentry), http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/link", drawing.ID), nil, http.StatusOK, &link)
	seed.link(store.ShareDocument, link.Token)
	approvalToken := tc.requestDrawingApproval(drawing.ID, http.StatusOK)
	seed.link(store.ShareDrawingApproval, approvalToken)
	tc.anonymous().ask(approvalToken, "沙發背牆可以留插座嗎？", http.StatusCreated)
	tc.do(http.MethodPost, fmt.Sprintf("/api/documents/%d/approval/reminded", drawing.ID), nil, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/peer-link", caseID), nil, http.StatusOK, &link)
	seed.link(store.SharePeer, link.Token)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/site-wall-link", caseID), nil, http.StatusOK, &link)
	seed.link(store.ShareSiteWall, link.Token)
	contact := value(canaryNotice)
	notice := tc.chooseNotice(caseID, store.NeighborNoticeInput{NeighborNoticeWords: store.NeighborNoticeWords{Place: &contact, ContactName: &contact}}, http.StatusOK)
	tc.giveNotice(caseID, notice.Key, false, http.StatusOK)
	_, openWall := client.shareGet("/api/share/" + link.Token)
	seed.wallWhileOpen = map[string]string{"while the site is open": openWall}
	var openProgress struct {
		Progress struct {
			MoveIn       json.RawMessage `json:"moveIn"`
			Arrangements json.RawMessage `json:"arrangements"`
		} `json:"progress"`
	}
	client.do(http.MethodGet, "/api/share/"+seed.links[store.ShareProgress], nil, http.StatusOK, &openProgress)
	seed.moveInBeforeAcceptance = map[string]string{"move-in days before acceptance": fmt.Sprintf(`{"moveIn":%s,"arrangements":%s}`, openProgress.Progress.MoveIn, openProgress.Progress.Arrangements)}
	var settlement store.SettlementRecord
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/settlement", caseID), nil, http.StatusOK, &settlement)
	tc.remindSettlement(settlement.ID, http.StatusOK)
	seed.link(store.ShareSettlement, settlement.ShareToken)
	for _, punch := range []int64{outlet.ID, paint.ID} {
		tc.do(http.MethodPost, fmt.Sprintf("/api/punch-items/%d/fixed", punch), nil, http.StatusOK, nil)
	}
	tc.sayWorkIsDone(caseID)
	client.do(http.MethodPost, "/api/share/"+seed.links[store.ShareAcceptance]+"/confirm", confirmRequest{Name: "陳小姐", Signature: sigDataURL, Seen: []string{tc.shownPage(seed.links[store.ShareAcceptance])}}, http.StatusOK, nil)
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/feedback-reminded", caseID), nil, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+seed.links[store.ShareProgress]+"/feedback", store.ClientFeedbackInput{Rating: 5, Comment: value(canaryFeedback), DisplayName: "陳小姐", ConsentPhotos: true}, http.StatusOK, nil)
	handoverKey := tc.handoverItem(caseID, store.HandoverItemInput{Name: "大門鑰匙", Quantity: 3, Note: value(canaryHandover)})
	handoverRemote := tc.handoverItem(caseID, store.HandoverItemInput{Name: "冷氣遙控器", Quantity: 2})
	seed.link(store.ShareHandover, tc.handoverLink(caseID))
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/handover-reminded", caseID), nil, http.StatusOK, nil)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/handover-items/%d/received", seed.links[store.ShareHandover], handoverKey.ID), map[string]bool{"received": true}, http.StatusOK, nil)
	client.do(http.MethodPost, fmt.Sprintf("/api/share/%s/handover-items/%d/received", seed.links[store.ShareHandover], handoverRemote.ID), map[string]bool{"received": true}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+seed.links[store.ShareHandover]+"/confirm", map[string]string{"name": "陳小姐", "signature": sigDataURL}, http.StatusOK, nil)

	var revised store.Quote
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/quotes", caseID), nil, http.StatusCreated, &revised)
	raised := item("水電", "全室配線", "式", 1000, 450000)
	raised["unitCost"] = 271828
	tc.do(http.MethodPut, fmt.Sprintf("/api/quotes/%d", revised.ID), map[string]any{"items": []map[string]any{raised, costed}, "applyDesignCredit": true, "exclusions": []string{value(canaryExclusion)}, "leftOut": []domain.LeftOutItem{{Trade: "木作", Name: value(canaryLaterItem), How: domain.LeftOutLater, Line: value(canaryExclusion)}}}, http.StatusOK, &revised)
	if revised.DesignCredit != 50000 {
		tc.t.Fatalf("revised quote credit = %d, want the agreed 50000", revised.DesignCredit)
	}
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", revised.ID), nil, http.StatusOK, &revised)
	seed.tokens[seed.links[store.ShareQuote]] = store.ShareQuote
	next := tc.nextVersion(revised.ID)
	tc.do(http.MethodPost, fmt.Sprintf("/api/quotes/%d/send", next.ID), nil, http.StatusOK, &next)
	seed.replacedQuoteLink = revised.ShareToken
	seed.tokens[revised.ShareToken] = store.ShareQuote
	seed.link(store.ShareQuote, next.ShareToken)

	intake := tc.newIntake("王小姐", value(canaryIntakeNote))
	tc.do(http.MethodPost, fmt.Sprintf("/api/client-intakes/%d/reminded", intake.ID), nil, http.StatusOK, nil)
	client.do(http.MethodPut, "/api/share/"+intake.Token+"/intake", intakeAnswers(), http.StatusOK, nil)
	seed.link(store.ShareClientIntake, intake.Token)
	otherIntake := tc.newIntake("李先生", value(canaryIntakeNote))
	seed.tokens[otherIntake.Token] = store.ShareClientIntake
	otherAnswers := intakeAnswers()
	otherAnswers.Lifestyle.StyleNote = value(canaryIntakeStyle)
	client.do(http.MethodPut, "/api/share/"+otherIntake.Token+"/intake", otherAnswers, http.StatusOK, nil)

	other := tc.newCase(value(canaryOtherCase))
	tc.do(http.MethodPut, fmt.Sprintf("/api/cases/%d/invoice-info", other), store.InvoiceInfoInput{BuyerType: store.InvoiceBuyerPersonal, BuyerName: value(canaryOtherInvoice)}, http.StatusOK, nil)
	tc.addExpense(other, store.ExpenseInput{SpentOn: "2026-11-30", Payee: "乙師傅", Trade: "木作", Amount: 9000, Note: value(canaryOtherCaseNote)})
	var otherLink shareLinkResponse
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/progress-link", other), nil, http.StatusOK, &otherLink)
	seed.otherCaseLink = otherLink.Token
	otherFirst := tc.assign(other, store.CrewAssignmentInput{Trade: "水電", CrewName: "丁師傅", StartsOn: "2026-12-01", EndsOn: "2026-12-03"})
	otherLater := tc.assign(other, store.CrewAssignmentInput{Trade: "木作", CrewName: "乙師傅", StartsOn: "2026-12-14", EndsOn: "2026-12-20"})
	otherFirstLink := tc.assignmentLink(otherFirst)
	client.do(http.MethodPost, "/api/share/"+otherFirstLink+"/done", map[string]any{"name": "丁師傅", "handoffNote": value(canaryOtherHandoff)}, http.StatusOK, nil)
	seed.tokens[otherFirstLink] = store.ShareCrew
	seed.tokens[tc.assignmentLink(otherLater)] = store.ShareCrew
	tc.do(http.MethodPost, "/api/stop-notices", store.StopNoticeInput{Title: value(canaryOtherNotice), StartsOn: "2026-12-05", EndsOn: "2026-12-08", Message: value(canaryOtherNotice), CaseIDs: []int64{other}}, http.StatusCreated, nil)
	tc.do(http.MethodPost, "/api/away-periods", store.AwayPeriodInput{StartsOn: "2026-12-10", EndsOn: "2026-12-12", Note: value(canaryAwayNote)}, http.StatusCreated, nil)
	tc.seedPortfolio(caseID, value, seed)
	return seed
}

func (tc *testClient) seedPortfolio(caseID int64, value func(leakCanary) string, seed *leakSweepSeed) {
	tc.t.Helper()
	work := tc.newWork(caseID, workInput("北歐小宅", tc.logDecodablePhoto(caseID, "2026-12-02")))
	tc.do(http.MethodDelete, fmt.Sprintf("/api/portfolio/works/%d/consent", work.ID), nil, http.StatusOK, nil)
	work = tc.publishWork(work.ID, store.PortfolioAgreementInput{AgreedBy: value(canaryClientName), AgreedOn: "2026-12-01", AgreedHow: "line"}, http.StatusOK)
	seed.portfolioPhoto = work.CoverPhotoID
	var sent store.PortfolioLink
	tc.do(http.MethodPost, "/api/portfolio/sends", store.PortfolioSendInput{Label: value(canaryIntakeNote)}, http.StatusOK, &sent)
	seed.link(store.SharePortfolio, sent.Token)
}

func (tc *testClient) seedVisitAsk(caseID, contactID int64, seed *leakSweepSeed) {
	tc.t.Helper()
	visitID := tc.newVisit(caseID, store.CrewAssignmentInput{Trade: "冷氣", StartsOn: "2027-03-02"})
	var view store.StandIn
	tc.do(http.MethodPost, fmt.Sprintf("/api/schedule/%d/stand-in/asks", visitID), store.VisitAsksInput{CrewContactIDs: []int64{contactID}}, http.StatusOK, &view)
	for _, candidate := range view.Candidates {
		if candidate.Ask != nil {
			seed.link(store.ShareCrewAsk, candidate.Ask.ShareToken)
		}
	}
}

func (tc *testClient) seedCrewPrices(caseID, contactA, contactB int64, seed *leakSweepSeed) {
	tc.t.Helper()
	var prices store.CaseCrewPrices
	tc.do(http.MethodPost, fmt.Sprintf("/api/cases/%d/crew-prices", caseID), store.CrewPriceAskInput{Trade: "水電", Location: "台北市", Note: seed.canaries[canaryPriceNote],
		Lines: []store.CrewPriceLineInput{priceLine("插座", "個", 1000)}, CrewContactIDs: []int64{contactA, contactB}}, http.StatusOK, &prices)
	quotes := prices.Requests[0].Quotes
	replyA, replyB := unitPrices(true, 500), unitPrices(true, *canaryAmount(seed.canaries[canaryCrewBPrice]))
	replyA.Remark, replyB.Remark = seed.canaries[canaryCrewAQuoted], seed.canaries[canaryCrewBQuoted]
	tc.replyPrice(quotes[0].ShareToken, replyA, http.StatusOK)
	tc.replyPrice(quotes[1].ShareToken, replyB, http.StatusOK)
	tc.do(http.MethodPost, fmt.Sprintf("/api/crew-price-quotes/%d/use", quotes[0].ID), store.CrewPriceUseInput{Revision: 1, Used: true}, http.StatusOK, nil)
	seed.link(store.ShareCrewPrice, quotes[0].ShareToken)
	seed.tokens[quotes[1].ShareToken] = store.ShareCrewPrice
}

func (tc *testClient) seedDrawingRevisions(caseID int64, crewAToken, crewBToken string, seed *leakSweepSeed, changeAfterOpening func()) {
	tc.t.Helper()
	value := func(canary leakCanary) string { return seed.canaries[canary] }
	client := tc.anonymous()
	upload := func(fields map[string]string) store.CaseDocument {
		return tc.uploadDocument(caseID, fields, "application/pdf", "%PDF-1.4 revision", http.StatusCreated)
	}
	wiring := upload(map[string]string{"title": "配電圖", "category": "drawing", "note": value(canaryDrawingMemo)})
	lighting := upload(map[string]string{"title": "燈具圖", "category": "drawing"})
	*tc.clock = tc.clock.Add(time.Minute)
	for _, token := range []string{crewAToken, crewBToken} {
		client.do(http.MethodGet, "/api/share/"+token, nil, http.StatusOK, nil)
	}
	changeAfterOpening()
	*tc.clock = tc.clock.Add(time.Minute)
	wiringGroup, lightingGroup := strconv.FormatInt(wiring.GroupID, 10), strconv.FormatInt(lighting.GroupID, 10)
	hidden := upload(map[string]string{"groupId": wiringGroup, "note": value(canaryRevisionQuiet), "affectsCrews": "false"})
	upload(map[string]string{"groupId": wiringGroup, "note": value(canaryRevisionA), "revisionTrades": "水電"})
	upload(map[string]string{"groupId": wiringGroup, "note": value(canaryRevisionB), "revisionTrades": "木作"})
	relit := upload(map[string]string{"groupId": lightingGroup, "note": value(canaryRevisionA)})
	client.do(http.MethodPost, "/api/share/"+crewAToken+"/drawing-views", store.DrawingViewInput{Name: value(canaryDrawingSeenA), DocumentID: relit.ID}, http.StatusOK, nil)
	client.do(http.MethodPost, "/api/share/"+crewBToken+"/drawing-views", store.DrawingViewInput{Name: value(canaryDrawingSeenB), DocumentID: relit.ID}, http.StatusOK, nil)
	seed.comparedDrawing, seed.retiredDrawing = wiring.ID, hidden.ID
	seed.crewWhileWorking = map[string]string{}
	for path, want := range map[string]int{
		"/api/share/" + crewAToken:                                       http.StatusOK,
		fmt.Sprintf("/api/share/%s/documents/%d", crewAToken, wiring.ID): http.StatusOK,
		fmt.Sprintf("/api/share/%s/documents/%d", crewAToken, hidden.ID): http.StatusNotFound,
	} {
		status, body := client.shareGet(path)
		if status != want {
			tc.t.Fatalf("GET %s while the crew is working: status %d, want %d", path, status, want)
		}
		seed.crewWhileWorking["while working "+path] = body
	}
}

func (tc *testClient) shareGet(path string) (int, string) {
	tc.t.Helper()
	response, err := tc.client.Get(tc.server.URL + path)
	if err != nil {
		tc.t.Fatalf("GET %s: %v", path, err)
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	if err != nil {
		tc.t.Fatalf("read %s: %v", path, err)
	}
	return response.StatusCode, string(body)
}

func shareLeakBodies(t *testing.T, client *testClient, seed *leakSweepSeed, kind store.ShareKind, token string) map[string]string {
	t.Helper()
	base := "/api/share/" + token
	bodies := map[string]string{}
	fetch := func(path string, wantStatus int) {
		status, body := client.shareGet(path)
		if status != wantStatus {
			t.Fatalf("GET %s: status %d, want %d, body %s", path, status, wantStatus, body)
		}
		bodies[path] = body
	}
	fetch(base, http.StatusOK)
	if kind == store.ShareQuote {
		fetch("/api/share/"+seed.replacedQuoteLink, http.StatusOK)
	}
	receiptStatus := http.StatusNotFound
	if kind == store.SharePeer {
		receiptStatus = http.StatusOK
	}
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.receiptPhoto), receiptStatus)
	fetch(fmt.Sprintf("%s/documents/%d", base, seed.internalDoc), receiptStatus)
	if kind == store.ShareCrew {
		maps.Copy(bodies, seed.crewWhileWorking)
	}
	if kind == store.ShareSiteWall {
		maps.Copy(bodies, seed.wallWhileOpen)
	}
	if kind == store.ShareProgress {
		maps.Copy(bodies, seed.moveInBeforeAcceptance)
	}
	fetch(fmt.Sprintf("%s/documents/%d", base, seed.comparedDrawing), http.StatusNotFound)
	fetch(fmt.Sprintf("%s/documents/%d", base, seed.retiredDrawing), http.StatusNotFound)
	if kind != store.SharePeer {
		fetch(fmt.Sprintf("%s/photos/%d", base, seed.crewBPhoto), http.StatusNotFound)
		fetch(fmt.Sprintf("%s/photos/%d", base, seed.crewBIssuePhoto), http.StatusNotFound)
		fetch(fmt.Sprintf("%s/photos/%d", base, seed.crewDonePhoto), http.StatusNotFound)
		fetch(fmt.Sprintf("%s/photos/%d", base, seed.crewBItemPhoto), http.StatusNotFound)
	}
	ownItemStatus := http.StatusNotFound
	if kind == store.SharePeer || kind == store.ShareCrew {
		ownItemStatus = http.StatusOK
	}
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.crewAItemPhoto), ownItemStatus)
	pairedStatus := http.StatusNotFound
	if kind == store.SharePeer || kind == store.ShareProgress || kind == store.ShareQuote {
		pairedStatus = http.StatusOK
	}
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.pairedPhoto), pairedStatus)
	weeklyStatus := pairedStatus
	if kind == store.ShareQuote {
		weeklyStatus = http.StatusNotFound
	}
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.weeklyPhoto), weeklyStatus)
	handoffPhotoStatus := http.StatusNotFound
	if kind == store.SharePeer || kind == store.ShareCrew {
		handoffPhotoStatus = http.StatusOK
	}
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.handoffPhoto), handoffPhotoStatus)
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.reworkPhoto), receiptStatus)
	proposalPhotoStatus := http.StatusNotFound
	if kind == store.SharePeer || kind == store.ShareProposal {
		proposalPhotoStatus = http.StatusOK
	}
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.proposalPhoto), proposalPhotoStatus)
	fetch(fmt.Sprintf("/api/inspiration-photos/%d", seed.inspirationPhoto), http.StatusUnauthorized)
	portfolioPhotoStatus := http.StatusNotFound
	if kind == store.SharePortfolio {
		portfolioPhotoStatus = http.StatusOK
	}
	fetch(fmt.Sprintf("%s/portfolio-photos/%d", base, seed.portfolioPhoto), portfolioPhotoStatus)
	fetch(fmt.Sprintf("/api/portfolio/photos/%d", seed.portfolioPhoto), http.StatusUnauthorized)
	todoPhotoStatus := http.StatusNotFound
	if kind == store.SharePeer || kind == store.ShareProgress {
		todoPhotoStatus = http.StatusOK
	}
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.todoPhoto), todoPhotoStatus)
	clientSelectionStatus, crewSelectionStatus := http.StatusNotFound, http.StatusNotFound
	if kind == store.SharePeer || kind == store.ShareProgress || kind == store.ShareSelections {
		clientSelectionStatus, crewSelectionStatus = http.StatusOK, http.StatusOK
	}
	if kind == store.ShareCrew {
		crewSelectionStatus = http.StatusOK
	}
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.selectionPhoto), crewSelectionStatus)
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.otherSelectionPhoto), clientSelectionStatus)
	draftSelectionStatus := clientSelectionStatus
	if kind == store.ShareProgress {
		draftSelectionStatus = http.StatusNotFound
	}
	fetch(fmt.Sprintf("%s/photos/%d", base, seed.draftSelectionPhoto), draftSelectionStatus)
	switch kind {
	case store.ShareDocument, store.ShareDrawingApproval:
		fetch(base+"/document", http.StatusOK)
	case store.ShareCrew:
		fetch(base+"/calendar.ics", http.StatusOK)
	case store.ShareCrewSchedule:
		fetch(base+"/schedule.ics", http.StatusOK)
		client.do(http.MethodPost, fmt.Sprintf("%s/visits/%d/confirm", base, seed.crewBVisit), map[string]string{"name": "甲師傅"}, http.StatusNotFound, nil)
		confirmPath := fmt.Sprintf("%s/visits/%d/confirm", base, seed.crewAVisit)
		var page crewScheduleView
		client.do(http.MethodGet, base, nil, http.StatusOK, &page)
		if finished := page.Schedule.Finished; len(finished) != 1 || finished[0].ID != seed.crewAFinished || finished[0].Needs[0].Kind != store.CrewNeedsRework {
			t.Fatalf("my schedule must list only this crew's own unfinished business: %+v", finished)
		}
		visits := page.Schedule.Visits
		visit := visits[slices.IndexFunc(visits, func(visit store.CrewScheduleVisit) bool { return visit.ID == seed.crewAVisit })]
		var confirmed json.RawMessage
		client.do(http.MethodPost, confirmPath, map[string]any{"name": "甲師傅", "seen": []string{visit.Fingerprint}}, http.StatusOK, &confirmed)
		bodies[confirmPath] = string(confirmed)
		client.do(http.MethodPost, fmt.Sprintf("%s/visits/%d/labor", base, seed.crewCVisit), map[string]any{"name": "甲師傅", "workers": 2}, http.StatusNotFound, nil)
		laborPath := fmt.Sprintf("%s/visits/%d/labor", base, seed.crewADayLabor)
		var reported json.RawMessage
		client.do(http.MethodPost, laborPath, map[string]any{"name": "甲師傅", "workers": 2}, http.StatusOK, &reported)
		if !strings.Contains(string(reported), `"todayWorkers":2`) {
			t.Fatalf("schedule labor report not shown: %s", reported)
		}
		bodies[laborPath] = string(reported)
		insurancePath := base + "/insurance"
		var insured json.RawMessage
		client.do(http.MethodPost, insurancePath, store.CrewInsuranceInput{ExpiresOn: "2027-04-30", Note: "甲師傅保單"}, http.StatusOK, &insured)
		if !strings.Contains(string(insured), `"expiresOn":"2027-04-30"`) {
			t.Fatalf("schedule insurance not shown: %s", insured)
		}
		bodies[insurancePath] = string(insured)
	case store.ShareProgress:
		fetch(base+"/closing", http.StatusOK)
		fetch(base+"/final", http.StatusOK)
		fetch(fmt.Sprintf("%s/appointments/%d/calendar.ics", base, seed.appointmentID), http.StatusOK)
	}
	return bodies
}

func anyBodyContains(bodies map[string]string, value string) bool {
	for _, body := range bodies {
		if strings.Contains(body, value) {
			return true
		}
	}
	return false
}

func meaningfulJSON(value any) bool {
	switch typed := value.(type) {
	case nil:
		return false
	case string:
		return typed != ""
	case float64:
		return typed != 0
	case bool:
		return typed
	case []any:
		return len(typed) > 0
	case map[string]any:
		return len(typed) > 0
	default:
		return true
	}
}

func deniedJSONKeys(value any, path string, denied func(string) bool, found *[]string) {
	switch typed := value.(type) {
	case map[string]any:
		for key, nested := range typed {
			if denied(key) && meaningfulJSON(nested) {
				*found = append(*found, fmt.Sprintf("%s.%s=%v", path, key, nested))
			}
			deniedJSONKeys(nested, path+"."+key, denied, found)
		}
	case []any:
		for index, nested := range typed {
			deniedJSONKeys(nested, path+"["+strconv.Itoa(index)+"]", denied, found)
		}
	}
}

func (rule shareLeakRule) deniesKey(key string) bool {
	if rule.noTokenKeys && strings.HasSuffix(strings.ToLower(key), "token") {
		return true
	}
	if slices.Contains(rule.deniedKeys, key) {
		return true
	}
	return slices.Contains(commonDeniedKeys, key) && !slices.Contains(rule.allowedKeys, key)
}

func TestEveryShareLinkHidesDesignerOnlyData(t *testing.T) {
	t.Parallel()
	tc := newTestClient(t)
	tc.login()
	seed := tc.seedLeakSweepCase()
	client := tc.anonymous()
	for kind, rule := range shareLeakSweep {
		t.Run(string(kind), func(t *testing.T) {
			token := seed.links[kind]
			if token == "" {
				t.Fatalf("sweep made no %q link", kind)
			}
			bodies := shareLeakBodies(t, client, seed, kind, token)
			for _, canary := range rule.visible {
				if seed.canaries[canary] == "" {
					t.Errorf("sweep has no value for %s", canary)
				}
				if !anyBodyContains(bodies, seed.canaries[canary]) {
					t.Errorf("%s link no longer shows %s: drop it from the visible list", kind, canary)
				}
			}
			for _, key := range rule.shownKeys {
				if !anyBodyContains(bodies, `"`+key+`"`) {
					t.Errorf("%s link no longer has %q, so the sweep stops covering it", kind, key)
				}
			}
			for path, body := range bodies {
				for canary, value := range seed.canaries {
					if !slices.Contains(rule.visible, canary) && strings.Contains(body, value) {
						t.Errorf("GET %s leaks %s (%q)", path, canary, value)
					}
				}
				for other, otherKind := range seed.tokens {
					own := slices.Contains(rule.ownTokens, otherKind) && seed.links[otherKind] == other
					if other != token && !own && !slices.Contains(rule.tokenKinds, otherKind) && strings.Contains(body, other) {
						t.Errorf("GET %s leaks a %s link token", path, otherKind)
					}
				}
				if strings.Contains(body, photometatest.Place) {
					t.Errorf("GET %s tells where a photo was taken", path)
				}
				if strings.Contains(body, seed.otherCaseLink) {
					t.Errorf("GET %s leaks another case's progress link", path)
				}
				var decoded any
				if json.Unmarshal([]byte(body), &decoded) != nil {
					continue
				}
				var found []string
				deniedJSONKeys(decoded, "", rule.deniesKey, &found)
				sort.Strings(found)
				for _, leak := range found {
					t.Errorf("GET %s exposes %s", path, leak)
				}
			}
		})
	}
}

func TestShareLeakSweepCoversEveryShareKind(t *testing.T) {
	t.Parallel()
	declared := declaredShareKinds(t)
	if len(declared) < 13 {
		t.Fatalf("found only %d share kinds: %v", len(declared), declared)
	}
	for _, kind := range declared {
		if _, ok := shareLeakSweep[kind]; !ok {
			t.Errorf("share kind %q has no entry in shareLeakSweep: seed a link of it and list what it may show", kind)
		}
	}
	for kind := range shareLeakSweep {
		if !slices.Contains(declared, kind) {
			t.Errorf("shareLeakSweep lists unknown share kind %q", kind)
		}
	}
}

func declaredShareKinds(t *testing.T) []store.ShareKind {
	t.Helper()
	files, err := filepath.Glob(filepath.Join("..", "store", "*.go"))
	if err != nil {
		t.Fatal(err)
	}
	fileSet := token.NewFileSet()
	var kinds []store.ShareKind
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		parsed, err := parser.ParseFile(fileSet, file, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		for _, declaration := range parsed.Decls {
			kinds = append(kinds, shareKindConstants(declaration)...)
		}
	}
	return kinds
}

func shareKindConstants(declaration ast.Decl) []store.ShareKind {
	general, ok := declaration.(*ast.GenDecl)
	if !ok || general.Tok != token.CONST {
		return nil
	}
	var kinds []store.ShareKind
	for _, spec := range general.Specs {
		valueSpec, ok := spec.(*ast.ValueSpec)
		if !ok {
			continue
		}
		typeName, ok := valueSpec.Type.(*ast.Ident)
		if !ok || typeName.Name != "ShareKind" {
			continue
		}
		for _, value := range valueSpec.Values {
			literal, ok := value.(*ast.BasicLit)
			if !ok || literal.Kind != token.STRING {
				continue
			}
			unquoted, err := strconv.Unquote(literal.Value)
			if err == nil {
				kinds = append(kinds, store.ShareKind(unquoted))
			}
		}
	}
	return kinds
}

func canaryAmount(value string) *int64 {
	amount, err := strconv.ParseInt(value, 10, 64)
	if err != nil {
		panic(err)
	}
	return &amount
}

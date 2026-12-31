package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"time"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

type shareCase struct {
	Name       string `json:"name"`
	Address    string `json:"address"`
	ClientName string `json:"clientName"`
	StartOn    string `json:"startOn,omitempty"`
	FinishOn   string `json:"finishOn,omitempty"`
	Sample     bool   `json:"sample,omitempty"`

	AcceptedAt *time.Time `json:"acceptedAt,omitempty"`

	WorkCalendar *domain.WorkCalendar `json:"workCalendar,omitempty"`
}

type shareProgress struct {
	SiteLogs      []store.SiteLog          `json:"siteLogs"`
	ChangeOrders  []store.ChangeOrder      `json:"changeOrders"`
	Payments      []store.PaymentMilestone `json:"payments"`
	Summary       store.CaseSummary        `json:"summary"`
	Upcoming      []shareScheduleItem      `json:"upcoming"`
	WeekAhead     []shareWeekDay           `json:"weekAhead"`
	Schedule      []shareScheduleItem      `json:"schedule"`
	DesignFees    []store.PaymentMilestone `json:"designFees"`
	Selections    []store.Selection        `json:"selections"`
	FinishChanges []store.FinishChange     `json:"finishChanges"`
	CanRepair     bool                     `json:"canRepair"`
	Rooms         []string                 `json:"rooms,omitempty"`
	Documents     []store.CaseDocument     `json:"documents"`
	Plans         []store.SharedPlan       `json:"plans,omitempty"`
	Repairs       []store.RepairRequest    `json:"repairs"`
	Todos         []clientTodo             `json:"todos"`
	DoneTasks     []shareDoneTask          `json:"doneTasks"`
	Warranty      *shareWarranty           `json:"warranty"`
	CareGuides    []store.CareGuide        `json:"careGuides"`
	CanRequest    bool                     `json:"canRequest"`
	Requests      []store.ClientRequest    `json:"requests"`
	Money         shareMoney               `json:"money"`
	Quote         *store.Quote             `json:"quote"`
	Appointments  []shareAppointment       `json:"appointments"`
	Stage         *shareStage              `json:"stage"`
	ClientItems   []shareClientItem        `json:"clientItems"`
	BeforeAfter   []shareBeforeAfterPair   `json:"beforeAfter"`
	Feedback      *shareFeedback           `json:"feedback"`

	Proposals []shareAgreedProposal `json:"proposals,omitempty"`
	Needs     *shareConfirmedList   `json:"needs,omitempty"`
	Outlets   *shareConfirmedList   `json:"outlets,omitempty"`
	Cabinets  *shareConfirmedList   `json:"cabinets,omitempty"`
	Lights    *shareConfirmedList   `json:"lights,omitempty"`
	Doors     *shareConfirmedList   `json:"doors,omitempty"`
	Aircons   *shareConfirmedList   `json:"aircons,omitempty"`

	DesignAgreement *shareSignedAgreement `json:"designAgreement,omitempty"`

	ConstructionContract *shareSignedAgreement `json:"constructionContract,omitempty"`

	DesignSteps       []shareDesignStep       `json:"designSteps,omitempty"`
	OpenDesignSteps   []shareDesignStep       `json:"openDesignSteps,omitempty"`
	DesignDateChanges []shareDesignDateChange `json:"designDateChanges,omitempty"`

	HandoverSignedAt *time.Time `json:"handoverSignedAt,omitempty"`
	AcceptedAt       *time.Time `json:"acceptedAt,omitempty"`
	AcceptedBy       string     `json:"acceptedBy,omitempty"`

	Photo     *store.ClientPhoto `json:"photo,omitempty"`
	Title     string             `json:"title,omitempty"`
	Words     string             `json:"words,omitempty"`
	ShiftedOn string             `json:"shiftedOn,omitempty"`

	Weekly []store.WeeklyReport `json:"weekly,omitempty"`
	MoveIn []moveInItem         `json:"moveIn,omitempty"`

	Arrangements []moveInArrangement `json:"arrangements,omitempty"`

	unseen unseenDays
}

type shareWarranty struct {
	domain.Warranty
	Months int                 `json:"months"`
	Items  []shareWarrantyItem `json:"items"`
}

type shareWarrantyItem struct {
	domain.Warranty
	Trade  string `json:"trade"`
	Months int    `json:"months"`
	Note   string `json:"note"`
}

func warrantyCard(c store.Case, items []store.WarrantyItem) *shareWarranty {
	if c.Warranty == nil {
		return nil
	}
	card := &shareWarranty{Warranty: *c.Warranty, Months: c.WarrantyMonths, Items: []shareWarrantyItem{}}
	for _, item := range items {
		if item.Warranty == nil {
			continue
		}
		card.Items = append(card.Items, shareWarrantyItem{Warranty: *item.Warranty, Trade: item.Trade, Months: item.Months, Note: item.Note})
	}
	return card
}

type shareScheduleItem struct {
	Trade    string `json:"trade"`
	StartsOn string `json:"startsOn"`
	EndsOn   string `json:"endsOn"`
}

const progressScheduleDays = 14

type shareView struct {
	Kind          store.ShareKind         `json:"kind"`
	Fingerprint   string                  `json:"fingerprint,omitempty"`
	Case          shareCase               `json:"case"`
	Quote         *store.Quote            `json:"quote,omitempty"`
	ChangeOrder   *store.ChangeOrder      `json:"changeOrder,omitempty"`
	Payment       *store.PaymentMilestone `json:"payment,omitempty"`
	Progress      *shareProgress          `json:"progress,omitempty"`
	Acceptance    *shareAcceptance        `json:"acceptance,omitempty"`
	Handover      *store.Handover         `json:"handover,omitempty"`
	ProgressToken string                  `json:"progressToken,omitempty"`
	Selections    []store.Selection       `json:"selections,omitempty"`

	SelectionTaxRate int  `json:"selectionTaxRate,omitempty"`
	QuoteSigned      bool `json:"quoteSigned,omitempty"`

	Family []store.FamilyOpinion `json:"family,omitempty"`

	Studio     *store.Studio           `json:"studio,omitempty"`
	Logo       *store.StudioLogo       `json:"logo,omitempty"`
	Color      string                  `json:"color,omitempty"`
	Contract   *shareContract          `json:"contract,omitempty"`
	Document   *store.CaseDocument     `json:"document,omitempty"`
	Meeting    *store.MeetingNote      `json:"meeting,omitempty"`
	Proposal   *shareProposal          `json:"proposal,omitempty"`
	Crew       *shareCrew              `json:"crew,omitempty"`
	Settlement *store.SettlementRecord `json:"settlement,omitempty"`
	Punch      *sharePunch             `json:"punch,omitempty"`
	Peer       json.RawMessage         `json:"peer,omitempty"`

	DrawingApproval *shareDrawingApproval `json:"drawingApproval,omitempty"`
	DesignAgreement *shareDesignAgreement `json:"designAgreement,omitempty"`
	Estimate        *shareEstimate        `json:"estimate,omitempty"`

	ConstructionContract *shareConstructionContract `json:"constructionContract,omitempty"`

	PriorEstimate *sharePriorEstimate   `json:"priorEstimate,omitempty"`
	QuoteRevision *shareQuoteRevision   `json:"quoteRevision,omitempty"`
	QuoteBook     *store.QuoteBook      `json:"quoteBook,omitempty"`
	Needs         *store.ClientNeeds    `json:"needs,omitempty"`
	Outlets       *store.ClientOutlets  `json:"outlets,omitempty"`
	Cabinets      *store.ClientCabinets `json:"cabinets,omitempty"`
	Lights        *store.ClientLights   `json:"lights,omitempty"`
	Doors         *store.ClientDoors    `json:"doors,omitempty"`
	Aircons       *store.ClientAircons  `json:"aircons,omitempty"`
	CrewPrice     *store.CrewPriceSheet `json:"crewPrice,omitempty"`
	CrewAsk       *store.VisitAskSheet  `json:"crewAsk,omitempty"`
	SiteWall      *shareSiteWall        `json:"siteWall,omitempty"`

	Transfer *store.SettlementTransfer `json:"settlementTransfer,omitempty"`

	HeldRetention *store.HeldRetention `json:"heldRetention,omitempty"`

	Installments *shareInstallments `json:"installments,omitempty"`
	OtherDue     *shareOtherDue     `json:"otherDue,omitempty"`

	InvoiceInfoEnabled bool                    `json:"invoiceInfoEnabled,omitempty"`
	InvoiceInfo        *store.InvoiceInfoInput `json:"invoiceInfo,omitempty"`

	StopNotices []store.ShareStopNotice `json:"stopNotices,omitempty"`

	PhotoDimensions []store.SharedPhotoDimensions `json:"photoDimensions,omitempty"`

	SeparateDesignFee *shareSeparateDesignFee `json:"separateDesignFee,omitempty"`
	Questions         *shareQuestions         `json:"questions,omitempty"`

	unseen unseenDays
}

type shareCrew struct {
	Trade        string                       `json:"trade"`
	CrewName     string                       `json:"crewName"`
	StartsOn     string                       `json:"startsOn"`
	EndsOn       string                       `json:"endsOn"`
	SundayWork   bool                         `json:"sundayWork"`
	Note         string                       `json:"note"`
	SiteRules    string                       `json:"siteRules"`
	WorkHours    string                       `json:"workHours"`
	WorkCalendar *domain.WorkCalendar         `json:"workCalendar,omitempty"`
	ConfirmedAt  *time.Time                   `json:"confirmedAt"`
	ConfirmedBy  string                       `json:"confirmedBy"`
	ByPhone      bool                         `json:"confirmedByPhone,omitempty"`
	CalledOffAt  *time.Time                   `json:"calledOffAt,omitempty"`
	ArrivedAt    *time.Time                   `json:"arrivedAt,omitempty"`
	DoneAt       *time.Time                   `json:"doneAt"`
	DoneBy       string                       `json:"doneBy"`
	DoneNote     string                       `json:"doneNote"`
	Unfinished   []store.CrewUnfinishedItem   `json:"unfinished"`
	PhotoIDs     []int64                      `json:"photoIds"`
	Drawings     []store.CaseDocument         `json:"drawings"`
	Updates      []shareDrawingUpdate         `json:"drawingUpdates"`
	DrawingViews []shareDrawingView           `json:"drawingViews"`
	Reschedule   *store.CrewRescheduleRequest `json:"reschedule"`
	DateChange   *store.CrewDates             `json:"dateChange,omitempty"`
	Neighbors    []shareCrewNeighbor          `json:"neighbors"`
	Work         store.CrewWork               `json:"work"`
	PunchItems   []sharePunchItem             `json:"punchItems"`
	Requests     []shareCrewRequest           `json:"requests"`
	Issues       []shareCrewIssue             `json:"issues"`
	Materials    []shareCrewMaterial          `json:"materials"`
	Selections   []shareCrewSelection         `json:"selections"`
	Outlets      *store.CrewOutlets           `json:"outlets,omitempty"`
	Cabinets     *store.CrewCabinets          `json:"cabinets,omitempty"`
	Lights       *store.CrewLights            `json:"lights,omitempty"`
	Doors        *store.CrewDoors             `json:"doors,omitempty"`
	Aircons      *store.CrewAircons           `json:"aircons,omitempty"`
	Claims       []shareCrewClaim             `json:"claims"`
	Statement    string                       `json:"statementLink,omitempty"`
	Pay          *shareCrewPay                `json:"pay"`
	Labor        *shareCrewLabor              `json:"labor"`
	WorkOrders   []shareWorkOrder             `json:"workOrders,omitempty"`
	AwaitsPay    bool                         `json:"awaitsPay,omitempty"`
	Handoff      *shareOwnHandoff             `json:"handoff"`
	Handoffs     []shareCrewHandoff           `json:"previousHandoffs"`
	PhotoItems   []shareCrewPhotoItem         `json:"photoItems"`

	RemovablePhotoIDs []int64 `json:"removablePhotoIds,omitempty"`

	Standards     []store.CrewStandard     `json:"standards"`
	ContentUpdate *store.CrewContentUpdate `json:"contentUpdate,omitempty"`
	CoverHolds    []store.CoverHold        `json:"coverHolds,omitempty"`
	TakeOver      *shareTakeOver           `json:"takeOver,omitempty"`
	Leave         *shareLeave              `json:"leave,omitempty"`
	Plans         []store.SharedPlan       `json:"plans,omitempty"`
	store.CrewDoneReview
}

type shareCrewLabor struct {
	DayRate int64                 `json:"dayRate"`
	Claimed int64                 `json:"claimed"`
	Direct  int64                 `json:"direct,omitempty"`
	Days    []shareCrewLaborEntry `json:"days"`
	Ack     *store.CrewPayAck     `json:"ack"`
	store.CrewPayStanding
}

type shareCrewLaborEntry struct {
	WorkOn  string `json:"workOn"`
	Workers int    `json:"workers"`
	Note    string `json:"note"`
}

func crewLabor(assignment store.CrewAssignment) *shareCrewLabor {
	if assignment.DayRate == nil {
		return nil
	}
	days := make([]shareCrewLaborEntry, len(assignment.LaborDays))
	for i, day := range assignment.LaborDays {
		days[i] = shareCrewLaborEntry{WorkOn: day.WorkOn, Workers: day.Workers, Note: day.Note}
	}
	return &shareCrewLabor{DayRate: *assignment.DayRate, Claimed: assignment.ChargedPay, Direct: assignment.DirectPay, Days: days, Ack: assignment.PayAck, CrewPayStanding: assignment.PayStanding()}
}

type shareCrewPay struct {
	Agreed  int64             `json:"agreed"`
	Claimed int64             `json:"claimed"`
	Direct  int64             `json:"direct,omitempty"`
	Ack     *store.CrewPayAck `json:"ack"`
	store.CrewPayStanding

	Stages       []domain.CrewPayStage `json:"stages,omitempty"`
	SplitUnknown bool                  `json:"splitUnknown,omitempty"`
	CaseAccepted bool                  `json:"caseAccepted,omitempty"`
}

func crewPay(assignment store.CrewAssignment, caseAccepted bool) *shareCrewPay {
	if assignment.AgreedPay == nil {
		return nil
	}
	split := assignment.PaySplit()
	return &shareCrewPay{Agreed: *assignment.AgreedPay, Claimed: assignment.ChargedPay, Direct: assignment.DirectPay, Ack: assignment.PayAck, CrewPayStanding: assignment.PayStanding(),
		Stages: split.Stages, SplitUnknown: split.Unknown, CaseAccepted: caseAccepted && len(split.Stages) > 0}
}

type shareContract struct {
	QuoteTotal          int64 `json:"quoteTotal"`
	OtherApprovedChange int64 `json:"otherApprovedChange"`
}

type shareAcceptance struct {
	Items      []store.PunchItem `json:"items"`
	AcceptedAt *time.Time        `json:"acceptedAt"`
	AcceptedBy string            `json:"acceptedBy"`
	Signed     bool              `json:"signed"`

	WarrantyEndsOn string `json:"warrantyEndsOn,omitempty"`

	Unfinished  stagePhase `json:"unfinished,omitempty"`
	CancelledAt *time.Time `json:"cancelledAt,omitempty"`

	Reports   []shareDefectReport `json:"reports"`
	CanReport bool                `json:"canReport"`
	Rooms     []string            `json:"rooms,omitempty"`
}

type confirmRequest struct {
	Name      string  `json:"name"`
	Choices   []int64 `json:"choices"`
	Signature string  `json:"signature"`

	Replies    []store.SelectionReply `json:"replies"`
	Seen       []string               `json:"seen"`
	PriceTotal *int64                 `json:"priceTotal"`
}

type rejectRequest struct {
	Name   string `json:"name"`
	Reason string `json:"reason"`
}

func (a *api) registerShare(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/share/{token}", a.limitSharePage(a.getShare))
	mux.HandleFunc("GET /api/share/{token}/todos", a.limitSharePage(a.getShareTodosLeft))
	mux.HandleFunc("POST /api/share/{token}/confirm", a.limitShareWrite(a.confirmShare))
	mux.HandleFunc("POST /api/share/{token}/needs-confirm", a.limitShareWrite(a.confirmShareNeeds))
	mux.HandleFunc("POST /api/share/{token}/outlets-confirm", a.limitShareWrite(a.confirmShareOutlets))
	mux.HandleFunc("POST /api/share/{token}/cabinets-confirm", a.limitShareWrite(a.confirmShareCabinets))
	mux.HandleFunc("POST /api/share/{token}/lights-confirm", a.limitShareWrite(a.confirmShareLights))
	mux.HandleFunc("POST /api/share/{token}/doors-confirm", a.limitShareWrite(a.confirmShareDoors))
	mux.HandleFunc("POST /api/share/{token}/aircons-confirm", a.limitShareWrite(a.confirmShareAircons))
	mux.HandleFunc("POST /api/share/{token}/needs-ask-change", a.limitShareWrite(a.askShareNeedsChange))
	mux.HandleFunc("POST /api/share/{token}/outlets-ask-change", a.limitShareWrite(a.askShareOutletsChange))
	mux.HandleFunc("POST /api/share/{token}/cabinets-ask-change", a.limitShareWrite(a.askShareCabinetsChange))
	mux.HandleFunc("POST /api/share/{token}/lights-ask-change", a.limitShareWrite(a.askShareLightsChange))
	mux.HandleFunc("POST /api/share/{token}/doors-ask-change", a.limitShareWrite(a.askShareDoorsChange))
	mux.HandleFunc("POST /api/share/{token}/aircons-ask-change", a.limitShareWrite(a.askShareAirconsChange))
	mux.HandleFunc("POST /api/share/{token}/selections/{id}/take-back", a.limitShareWrite(a.takeBackShareSelection))
	mux.HandleFunc("POST /api/share/{token}/reject", a.limitShareWrite(a.rejectShare))
	mux.HandleFunc("POST /api/share/{token}/proposal-reply", a.limitShareWrite(a.replyShareProposal))
	mux.HandleFunc("POST /api/share/{token}/selection-opinion", a.limitShareOpinion(a.saveShareSelectionOpinion))
	mux.HandleFunc("POST /api/share/{token}/proposal-opinion", a.limitShareOpinion(a.saveShareProposalOpinion))
	mux.HandleFunc("GET /api/share/{token}/photos/{id}", a.limitShareFile(a.getSharePhoto))
	mux.HandleFunc("GET /api/share/{token}/closing", a.limitSharePage(a.getShareClosing))
	mux.HandleFunc("GET /api/share/{token}/final", a.limitSharePage(a.getShareFinalDesign))
	mux.HandleFunc("GET /api/share/{token}/signature", a.limitShareFile(a.getShareSignature))
	mux.HandleFunc("GET /api/share/{token}/signatures/{kind}/{id}", a.limitShareFile(a.getShareProgressSignature))
}

func (a *api) resolve(w http.ResponseWriter, r *http.Request) (store.ShareLink, bool) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	link, err := a.store.ResolveShareLink(r.Context(), r.PathValue("token"))
	if err != nil {
		a.writeClosedLink(w, r)
		return store.ShareLink{}, false
	}
	return link, true
}

func (a *api) getShare(w http.ResponseWriter, r *http.Request) {
	token := r.PathValue("token")
	if hit, ok := a.shareCache.lookup(token); ok {
		if hit.recordOpen && !a.authenticated(r) {
			a.recordDaysSeen(r.Context(), hit.unseen)
			if a.recordShareOpen(r.Context(), token) {
				a.shareCache.openRecorded(token, a.store.Now())
			}
		}
		writeShareBody(w, hit.body)
		return
	}
	stamp := a.shareCache.stamp()
	link, err := a.store.ResolveShareLink(r.Context(), token)
	if err != nil {
		a.serveOtherShare(w, r, token, stamp)
		return
	}
	designer := a.authenticated(r)
	var openRecordedAt time.Time
	if !designer && a.recordShareOpen(r.Context(), link.Token) {
		openRecordedAt = a.store.Now()
	}
	view, err := a.buildShareView(r.Context(), link)
	if err == nil && designer {
		err = a.previewList(r.Context(), link, &view)
	}
	if err != nil {
		writeStoreError(w, err)
		return
	}
	body, err := json.Marshal(view)
	if err != nil {
		writeStoreError(w, err)
		return
	}
	body = append(body, '\n')
	if !designer {
		a.recordDaysSeen(r.Context(), view.unseen)
	}
	if !view.hasUnsentList() {
		a.shareCache.store(link.Token, body, stamp, openRecordedAt, view.unseen)
	}
	writeShareBody(w, body)
}

func (a *api) serveOtherShare(w http.ResponseWriter, r *http.Request, token string, stamp shareViewStamp) {
	if a.serveCrewStatement(w, r, token, stamp) || a.serveCrewSchedule(w, r, token, stamp) || a.serveClientIntake(w, r, token) || a.servePortfolio(w, r, token) {
		return
	}
	a.resolve(w, r)
}

func (a *api) recordShareOpen(ctx context.Context, token string) bool {
	recorded, err := a.store.RecordShareOpen(ctx, token)
	if err != nil {
		slog.Error("record share open", "error", err)
	}
	return recorded
}

func (a *api) recordDaysSeen(ctx context.Context, shown unseenDays) {
	if err := a.store.RecordDecideDaysSeen(ctx, shown.decide); err != nil {
		slog.Error("record decide days seen", "error", err)
	}
	if err := a.store.RecordMoveInSeen(ctx, shown.moveIn); err != nil {
		slog.Error("record move-in days seen", "error", err)
	}
}

func writeShareBody(w http.ResponseWriter, body []byte) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}

func (a *api) buildShareView(ctx context.Context, link store.ShareLink) (shareView, error) {
	fingerprint, err := a.store.LinkFingerprint(ctx, link)
	if err != nil {
		return shareView{}, err
	}
	var c store.Case
	var studio store.Studio
	var logo *store.StudioLogo
	reads := []viewRead{readByID(&c, link.CaseID, a.store.GetCase), readInto(&studio, a.store.GetStudio)}
	if !shareKindsWithoutLogo[link.Kind] {
		reads = append(reads, readInto(&logo, a.store.GetStudioLogo))
	}
	if err := a.store.Together(ctx, reads...); err != nil {
		return shareView{}, err
	}
	ctx = store.WithCaseReads(store.WithLoadedCase(ctx, c), c.ID)
	view := shareView{Kind: link.Kind, Fingerprint: fingerprint, Logo: logo, Case: shareCase{Name: c.Name, Address: c.Address, ClientName: c.ClientName, StartOn: c.StartOn, FinishOn: c.FinishOn, Sample: c.Sample}}
	if c.AcceptedAt != nil {
		view.Case.FinishOn = ""
	}
	if !shareKindsWithoutLogo[link.Kind] {
		view.Color = studio.Color
	}
	issuesInvoices := studio.IssuesInvoices
	studio = studio.ForClients()
	if link.Kind != store.SharePayment && link.Kind != store.ShareSettlement {
		studio = studio.WithoutBankAccount()
	}
	if !studio.IsEmpty() {
		view.Studio = &studio
	}
	switch link.Kind {
	case store.ShareQuote:
		err = a.attachQuote(ctx, &view, c, link)
		return view, err
	case store.ShareChangeOrder:
		var order store.ChangeOrder
		var summary store.CaseSummary
		if err := a.store.Together(ctx, readByID(&order, link.TargetID, a.store.GetChangeOrder), readByID(&summary, c.ID, a.store.ClientCaseSummary)); err != nil {
			return shareView{}, err
		}
		order = order.ForClient()
		view.ChangeOrder = &order
		view.Case.WorkCalendar = c.WorkCalendar
		view.Contract = contractBeside(summary, order)
		return view, nil
	case store.SharePayment:
		if issuesInvoices {
			view.InvoiceInfoEnabled = true
			view.InvoiceInfo = shareInvoiceInfo(c)
		}
		err = a.attachPayment(ctx, &view, c, link.TargetID)
		return view, err
	case store.ShareProgress:
		view.Progress = &shareProgress{}
		view.Case.WorkCalendar = c.WorkCalendar
		err = a.store.Together(ctx,
			readInto(view.Progress, func(ctx context.Context) (shareProgress, error) { return a.buildProgress(ctx, c) }),
			readByID(&view.StopNotices, c.ID, a.store.ShareStopNotices))
		view.unseen = view.Progress.unseen
		return view, err
	case store.ShareAcceptance:
		view.Acceptance, err = a.shareAcceptanceView(ctx, c)
		if c.AcceptedAt != nil {
			view.ProgressToken = a.store.ActiveShareToken(ctx, store.ShareProgress, link.CaseID)
			if c.Warranty != nil {
				view.Acceptance.WarrantyEndsOn = c.Warranty.EndsOn
			}
		}
		return view, err
	case store.ShareHandover:
		handover, err := a.store.CaseHandover(ctx, link.CaseID)
		view.Handover = &handover
		view.ProgressToken = a.store.ActiveShareToken(ctx, store.ShareProgress, link.CaseID)
		if err == nil && handover.SignedAt != nil {
			view.HeldRetention, err = a.store.HeldRetention(ctx, link.CaseID)
		}
		return view, err
	case store.ShareSelections:
		var selections []store.Selection
		var questions []store.ClientRequest
		err := a.store.Together(ctx,
			readByID(&selections, link.CaseID, a.store.ListSelections),
			readByID(&questions, link.CaseID, a.store.ListSelectionQuestions),
			readInto(&view.Family, func(ctx context.Context) ([]store.FamilyOpinion, error) { return a.linkOpinions(ctx, link) }),
			func(ctx context.Context) (err error) {
				view.SelectionTaxRate, view.QuoteSigned, err = a.store.QuoteTaxRate(ctx, link.CaseID)
				return err
			})
		if err != nil {
			return shareView{}, err
		}
		if selections, err = a.store.WithTakeBackDeadlines(ctx, link.CaseID, selections); err != nil {
			return shareView{}, err
		}
		view.Selections = store.SelectionsForClient(selections)
		view.unseen.decide = store.UnseenDecideDays(selections)
		view.Questions = shareQuestionsFor(c, questions, true)
		return view, nil
	case store.ShareDocument:
		document, err := a.store.LatestDocument(ctx, link.TargetID)
		document = document.ForClient()
		view.Document = &document
		return view, err
	case store.ShareMeeting:
		var note store.MeetingNote
		var questions []store.ClientRequest
		err := a.store.Together(ctx, readByID(&note, link.TargetID, a.store.GetMeeting), a.questionsRead(c.ID, link, &questions))
		view.Questions = shareQuestionsFor(c, questions, meetingOpen(note))
		note = note.ForClient()
		note.ShareToken = ""
		view.Meeting = &note
		return view, err
	case store.ShareProposal:
		if view.Proposal, err = a.buildShareProposal(ctx, link); err != nil {
			return view, err
		}
		view.Family, err = a.linkOpinions(ctx, link)
		return view, err
	case store.ShareDesignAgreement:
		view.DesignAgreement, err = a.buildShareDesignAgreement(ctx, link)
		if err != nil {
			return view, err
		}
		view.Questions, err = a.shareQuestions(ctx, c, link, agreementOpen(view.DesignAgreement.DesignAgreement))
		return view, err
	case store.ShareConstructionContract:
		view.ConstructionContract, err = a.buildShareConstructionContract(ctx, link)
		if err != nil {
			return view, err
		}
		view.Questions, err = a.shareQuestions(ctx, c, link, contractOpen(view.ConstructionContract.ConstructionContract))
		return view, err
	case store.ShareEstimate:
		view.Estimate, err = a.buildShareEstimate(ctx, link)
		return view, err
	case store.ShareNeeds:
		return view, attachClientList(ctx, a, &view, &view.Needs, c, link, a.store.ClientNeeds)
	case store.ShareCabinets:
		return view, attachClientList(ctx, a, &view, &view.Cabinets, c, link, a.store.ClientCabinets)
	case store.ShareLights:
		return view, attachClientList(ctx, a, &view, &view.Lights, c, link, a.store.ClientLights)
	case store.ShareDoors:
		return view, attachClientList(ctx, a, &view, &view.Doors, c, link, a.store.ClientDoors)
	case store.ShareAircons:
		return view, attachClientList(ctx, a, &view, &view.Aircons, c, link, a.store.ClientAircons)
	case store.ShareOutlets:
		return view, attachClientList(ctx, a, &view, &view.Outlets, c, link, a.store.ClientOutlets)
	case store.ShareCrew:
		view.Case.ClientName = ""
		view.Crew, view.StopNotices, err = a.buildCrew(ctx, link, c,
			readInto(&view.PhotoDimensions, func(ctx context.Context) ([]store.SharedPhotoDimensions, error) {
				return a.sharedPhotoDimensions(ctx, link)
			}))
		return view, err
	case store.ShareSettlement:
		var record store.SettlementRecord
		var questions []store.ClientRequest
		if err := a.store.Together(ctx, readByID(&record, link.TargetID, a.store.GetSettlement), a.questionsRead(c.ID, link, &questions)); err != nil {
			return shareView{}, err
		}
		view.Settlement = shareSettlement(record)
		view.Questions = &shareQuestions{CanAsk: settlementOpen(record), Items: questions}
		if settlementTakesTransfers(record) {
			transfer, err := a.store.SettlementTransfer(ctx, link.CaseID)
			view.Transfer = &transfer
			return view, err
		}
		return view, nil
	case store.SharePunch:
		view.Case.ClientName = ""
		err = a.store.Together(ctx,
			readInto(&view.Punch, func(ctx context.Context) (*sharePunch, error) { return a.buildPunch(ctx, link) }),
			readInto(&view.PhotoDimensions, func(ctx context.Context) ([]store.SharedPhotoDimensions, error) {
				return a.sharedPhotoDimensions(ctx, link)
			}))
		return view, err
	case store.SharePeer:
		view.Peer, err = a.buildPeerView(ctx, link.CaseID)
		return view, err
	case store.ShareCrewPrice:
		sheet, err := a.store.CrewPriceSheet(ctx, link.TargetID)
		view.Case, view.CrewPrice, view.Fingerprint = shareCase{Sample: view.Case.Sample}, &sheet, sheet.Fingerprint
		return view, err
	case store.ShareCrewAsk:
		sheet, err := a.store.VisitAskSheet(ctx, link.TargetID)
		view.Case, view.CrewAsk = shareCase{Sample: view.Case.Sample}, &sheet
		return view, err
	case store.ShareSiteWall:
		view.SiteWall, err = a.siteWallShare(ctx, c)
		view.Case, studio = shareCase{Sample: view.Case.Sample}, contactOnly(studio)
		return view, err
	case store.ShareDrawingApproval:
		var questions []store.ClientRequest
		err := a.store.Together(ctx,
			readInto(&view.DrawingApproval, func(ctx context.Context) (*shareDrawingApproval, error) { return a.buildDrawingApproval(ctx, link) }),
			a.questionsRead(c.ID, link, &questions))
		if err != nil {
			return shareView{}, err
		}
		view.Questions = shareQuestionsFor(c, questions, drawingOpen(view.DrawingApproval.Document))
		return view, nil
	default:
		return shareView{}, fmt.Errorf("unknown share kind %q", link.Kind)
	}
}

func (a *api) buildCrew(ctx context.Context, link store.ShareLink, c store.Case, beside ...viewRead) (*shareCrew, []store.ShareStopNotice, error) {
	var (
		assignment store.CrewAssignment
		drawings   []store.CaseDocument
		pins       []store.PlanPin
		statement  string
	)
	err := a.store.TogetherWithMain(ctx,
		readByID(&assignment, link.TargetID, a.store.GetCrewAssignment),
		readByID(&drawings, link.CaseID, a.store.ListLatestDrawings),
		readByID(&pins, link.CaseID, a.store.CasePlanPins),
		readByID(&statement, link.TargetID, a.store.CrewStatementTokenForAssignment))
	if err != nil {
		return nil, nil, err
	}
	var (
		drawingStatuses []store.CrewDrawingStatus
		schedule        []store.CrewAssignment
		work            store.CrewWork
		punchItems      []sharePunchItem
		requests        []shareCrewRequest
		issues          []shareCrewIssue
		claims          []shareCrewClaim
		materials       []shareCrewMaterial
		selections      []shareCrewSelection
		outlets         *store.CrewOutlets
		cabinets        *store.CrewCabinets
		lights          *store.CrewLights
		doors           *store.CrewDoors
		aircons         *store.CrewAircons
		undoablePhotos  []int64
		stopNotices     []store.ShareStopNotice
		takeOverChecks  []store.WorkStandardList
		leaving         store.CrewLeaveState
	)
	reads := append([]viewRead{
		readByID(&schedule, assignment.CaseID, a.store.ListCaseSchedule),
		readForCrew(&selections, assignment, a.shareCrewSelections),
		readForCrew(&outlets, assignment, a.store.CrewOutlets),
		readForCrew(&cabinets, assignment, a.store.CrewCabinets),
		readForCrew(&lights, assignment, a.store.CrewLights),
		readForCrew(&doors, assignment, a.store.CrewDoors),
		readForCrew(&aircons, assignment, a.store.CrewAircons),
		readForCrew(&undoablePhotos, assignment, a.store.PhotosTheCrewCanUndo),
		readInto(&work, func(ctx context.Context) (store.CrewWork, error) {
			return a.store.CrewWorkForTrade(ctx, assignment.CaseID, assignment.Trade)
		}),
		readForCrew(&drawingStatuses, assignment, a.store.CrewDrawingStatusesFor),
		readInto(&punchItems, func(ctx context.Context) ([]sharePunchItem, error) {
			return a.sharePunchItems(ctx, store.PunchScope{CaseID: assignment.CaseID, Trade: assignment.Trade})
		}),
		readForCrew(&requests, assignment, a.shareCrewRequests),
		readForCrew(&issues, assignment, a.shareCrewIssues),
		readForCrew(&claims, assignment, a.shareCrewClaims),
		readForCrew(&materials, assignment, a.shareCrewMaterials),
		readInto(&stopNotices, func(ctx context.Context) ([]store.ShareStopNotice, error) {
			return a.store.CrewShareStopNotices(ctx, c.ID, caseWorkCalendar(c), assignment.SundayWork)
		}),
	}, beside...)
	if asksTakeOver(assignment, a.todayInTaipei()) {
		reads = append(reads, readInto(&takeOverChecks, a.store.ListTakeOverChecks))
	}
	shift := domain.ShiftDay(a.store.Now())
	if assignment.AsksLeaveOn(shift) {
		reads = append(reads, readInto(&leaving, func(ctx context.Context) (store.CrewLeaveState, error) {
			return a.store.CrewLeaveState(ctx, assignment, shift)
		}))
	}
	err = a.store.Together(ctx, reads...)
	if err != nil {
		return nil, nil, err
	}
	work.Items = assignment.MarkExtraPay(work.Items)
	shown := shareCrew{
		Trade: assignment.Trade, CrewName: assignment.CrewName, StartsOn: assignment.StartsOn, EndsOn: assignment.EndsOn, SundayWork: assignment.SundayWork,
		Note: assignment.Note, SiteRules: assignment.SiteRules, ConfirmedAt: assignment.ConfirmedAt, ConfirmedBy: assignment.ConfirmedBy, ByPhone: assignment.ByPhone,
		CalledOffAt: assignment.CalledOffAt, ArrivedAt: assignment.ArrivedAt, DoneAt: assignment.DoneAt, DoneBy: assignment.DoneBy, DoneNote: assignment.DoneNote, Unfinished: assignment.Unfinished, PhotoIDs: assignment.PhotoIDs, RemovablePhotoIDs: removableDonePhotos(assignment, undoablePhotos), Drawings: drawings,
		Updates: shareDrawingUpdates(drawingStatuses), DrawingViews: shareDrawingViews(drawingStatuses),
		Reschedule: assignment.Reschedule, DateChange: assignment.DateChange, Neighbors: crewNeighbors(assignment, schedule), Work: work, PunchItems: punchItems,
		Requests: requests, Issues: issues, Materials: materials, Selections: selections, Outlets: outlets, Cabinets: cabinets, Lights: lights, Doors: doors, Aircons: aircons, Claims: claims, Statement: statement, Pay: crewPay(assignment, c.AcceptedAt != nil), Labor: crewLabor(assignment), WorkOrders: shareWorkOrders(assignment),
		Handoff: ownHandoff(assignment), Handoffs: previousHandoffs(assignment, schedule), PhotoItems: shareCrewPhotoItems(assignment, undoablePhotos), Standards: assignment.CrewStandards(), ContentUpdate: assignment.CrewUpdate(), CoverHolds: assignment.CoverHolds, TakeOver: shareTakeOverOf(assignment, schedule, takeOverChecks, a.todayInTaipei()), Leave: shareLeaveOf(assignment, schedule, leaving, shift), CrewDoneReview: assignment.CrewDoneReview,
		WorkHours: c.WorkHours, WorkCalendar: c.WorkCalendar,
	}
	if assignment.ByPhone {
		shown.ConfirmedAt = nil
	}
	if c.WorkCalendar != nil && len(assignment.CoveredDays) > 0 {
		calendar := assignment.CalendarWith(*c.WorkCalendar)
		shown.WorkCalendar = &calendar
	}
	if assignment.CalledOffAt != nil {
		shown.Pay = nil
	}
	shown.AwaitsPay = c.AcceptedAt == nil && assignment.AwaitsPay()
	shown.Plans = crewPlans(assignment, drawings, pins, shown)
	return &shown, stopNotices, nil
}

func contractBeside(summary store.CaseSummary, order store.ChangeOrder) *shareContract {
	if summary.ConfirmedQuoteTotal == 0 {
		return nil
	}
	other := summary.ApprovedChangeTotal
	if order.Status == store.ChangeOrderApproved {
		other -= order.Total
	}
	return &shareContract{QuoteTotal: summary.ConfirmedQuoteTotal, OtherApprovedChange: other}
}

func (a *api) buildProgress(ctx context.Context, c store.Case) (shareProgress, error) {
	caseID := c.ID
	sources := clientTodoSources{Case: c}
	var (
		milestones    store.CaseMilestones
		money         shareMoneyReads
		summary       store.CaseSummary
		design        store.ClientDesignSchedule
		quotes        []store.Quote
		orders        []store.ChangeOrder
		selections    []store.Selection
		plan          progressSchedule
		scope         store.ConstructionScope
		logs          []store.SiteLog
		repairs       []store.RepairRequest
		rooms         []string
		requests      []store.ClientRequest
		documents     []store.CaseDocument
		openTasks     []store.Todo
		doneTasks     []store.Todo
		clientItems   []store.ClientItem
		finishChanges []store.FinishChange
		warrantyItems []store.WarrantyItem
		careGuides    []store.CareGuide
		appointments  []store.Appointment
		beforeAfter   []shareBeforeAfterPair
		feedback      *shareFeedback
		stageFacts    store.DesignStageFacts
		planContent   store.ClientPlanContent
		cover         store.ClientCover
	)
	reads := append([]viewRead{
		readByID(&milestones, caseID, a.store.ListCaseMilestones),
		readByID(&quotes, caseID, a.store.ListQuotes),
		readInto(&plan, func(ctx context.Context) (progressSchedule, error) { return a.caseSchedule(ctx, c) }),
		func(ctx context.Context) (err error) {
			scope, stageFacts, err = a.store.ConstructionScopeAndDesignStage(ctx, caseID)
			return err
		},
		readByID(&summary, caseID, a.store.ClientCaseSummary),
		readByID(&design, caseID, a.store.ClientDesignSchedule),
		readByID(&orders, caseID, a.store.ListChangeOrders),
		readByID(&selections, caseID, a.store.ListSelections),
		readByID(&logs, caseID, a.store.ListProgressSiteLogs),
		readByID(&repairs, caseID, a.store.ListRepairs),
		readByID(&requests, caseID, a.store.ListClientRequests),
		readByID(&documents, caseID, a.store.ListClientDocuments),
		readByID(&planContent, caseID, a.store.ClientPlanContent),
		readByID(&cover, caseID, a.store.ClientCover),
		func(ctx context.Context) (err error) {
			openTasks, doneTasks, err = a.store.ListShareClientTodos(ctx, caseID)
			return err
		},
		readByID(&clientItems, caseID, a.store.CaseClientItems),
		readByID(&finishChanges, caseID, a.store.ListFinishChanges),
		readByID(&warrantyItems, caseID, a.store.ListWarrantyItems),
		readByID(&appointments, caseID, a.store.UpcomingAppointments),
		readByID(&beforeAfter, caseID, a.shareBeforeAfter),
		readInto(&feedback, func(ctx context.Context) (*shareFeedback, error) { return a.progressFeedback(ctx, c) }),
	}, slices.Concat(a.clientTodoReads(caseID, &sources), a.shareMoneyReads(caseID, &money))...)
	if c.Warranty != nil {
		reads = append(reads, readInto(&careGuides, a.store.ListCareGuides))
	}
	if c.CanReportRepair() {
		reads = append(reads, readByID(&rooms, caseID, a.store.DefectReportRooms))
	}
	if err := a.store.Together(ctx, reads...); err != nil {
		return shareProgress{}, err
	}
	visible := []store.ChangeOrder{}
	for _, order := range orders {
		if order.Status != store.ChangeOrderDraft {
			visible = append(visible, order.ForClient())
		}
	}
	payments, designFees, advances := milestones.Payments, milestones.DesignFees, milestones.Advances
	sources.Quotes, sources.Selections, sources.ChangeOrders, sources.ClientTasks, sources.ClientItems = quotes, selections, visible, openTasks, clientItems
	sources.Payments, sources.DesignFees, sources.Advances = payments, designFees, advances
	todos := shownToClient(buildClientTodos(a.todayInTaipei(), sources))
	if c.AcceptedAt != nil {
		todos = withoutExpiredDocuments(todos)
	}
	todos = withFeedbackTodo(todos, feedback)
	designSteps, openDesignSteps := shareDesignSteps(design.Steps), []shareDesignStep(nil)
	if design.OpenOnly {
		designSteps, openDesignSteps = nil, designSteps
	}
	stage := progressStage(c, plan.assignments, scope, summary.ConfirmedQuoteTotal > 0, a.todayInTaipei())
	stage = progressStageWithDesign(stage, c.StartOn, designStageOf(stageFacts, sources, nil, "").forClient())
	sharedItems := shareClientItems(clientItems, a.todayInTaipei())
	if c.AcceptedAt != nil {
		sharedItems = withoutOpenQuestions(sharedItems)
	}
	moveIn, arrangements := moveInLists(moveInSources{MoveInRecord: store.MoveInRecord{Case: c, Schedule: plan.assignments, Scope: scope, ClientItems: clientItems, Plan: cover.MoveIn}, Today: a.todayInTaipei()})
	markNoisyDays(plan, c, cover.Notice)
	unseen := unseenDays{moveIn: untoldMoveIn(c, cover.MoveIn, moveIn)}
	if sources.SelectionsShare.Token != "" {
		unseen.decide = store.UnseenFirstDecideDay(selections)
	}
	designDateChanges := shareDesignDateChanges(design.Steps)
	if c.AcceptedAt != nil {
		cover.ShiftedOn = ""
		designSteps, openDesignSteps, designDateChanges = nil, nil, nil
	}
	return shareProgress{unseen: unseen, MoveIn: moveInForClient(c, cover.MoveIn, moveIn), Arrangements: arrangementsForClient(c, cover.MoveIn, arrangements), Quote: confirmedQuoteForClient(quotes), CareGuides: caseCareGuides(careGuides, warrantyItems, plan.All, confirmedQuoteForClient(quotes)), Money: a.caseShareMoney(c, money, payments, designFees, advances), CanRequest: c.CanRequestChange(), Requests: store.ClientRequestsForClient(requests), Todos: todos, DoneTasks: shareDoneTasks(doneTasks), Documents: documents, Plans: store.ClientPlans(documents, planContent, selections), SiteLogs: logs, ChangeOrders: visible, Payments: store.WithoutReminders(payments), Summary: clientProgressSummary(summary), Upcoming: plan.Upcoming, WeekAhead: plan.WeekAhead, Schedule: plan.All, DesignFees: store.WithoutReminders(designFees), Selections: confirmedSelections(selections),
		FinishChanges: finishChanges, CanRepair: c.CanReportRepair(), Rooms: rooms, Repairs: repairs, Warranty: warrantyCard(c, warrantyItems),
		Appointments: shareAppointments(appointments, cover.DaysAway), Stage: stage, ClientItems: sharedItems, BeforeAfter: beforeAfter, Feedback: feedback, Proposals: agreedProposals(sources.Proposals), Needs: confirmedList("需求清單", sources.NeedsShare), Outlets: confirmedList("開關插座表", sources.OutletsShare), Cabinets: confirmedList("櫃體表", sources.CabinetsShare), Lights: confirmedList("燈具表", sources.LightsShare), Doors: confirmedList("室內門表", sources.DoorsShare), Aircons: confirmedList("冷氣配置表", sources.AirconsShare), DesignAgreement: signedAgreement(sources.DesignAgreements), ConstructionContract: signedContract(sources.Contracts), DesignSteps: designSteps, OpenDesignSteps: openDesignSteps, DesignDateChanges: designDateChanges, HandoverSignedAt: c.HandoverSignedAt, AcceptedAt: c.AcceptedAt, AcceptedBy: c.AcceptedBy, Photo: cover.Photo, Title: cover.Title, Words: cover.Words, ShiftedOn: cover.ShiftedOn, Weekly: cover.Weekly}, nil
}

func clientProgressSummary(summary store.CaseSummary) store.CaseSummary {
	summary.ExpenseTotal = 0
	summary.RefundedTotal = 0
	summary.OverdueTodos = 0
	summary.TodosDue = 0
	summary.OpenRepairs = 0
	summary.OpenDefectReports = 0
	summary.ChangeReplyOverdue = 0
	summary.DesignFeeTotal = 0
	summary.DesignPaidTotal = 0
	summary.ClientTodos = 0
	summary.OverdueClientTodos = 0
	summary.ClientRemindsDue = 0
	summary.ClientRemindsExpired = 0
	summary.OpenClientRequests = 0
	summary.OpenQuoteQuestions = 0
	summary.OpenAgreementQuestions = 0
	summary.OpenContractQuestions = 0
	summary.OpenSelectionQuestions = 0
	summary.OpenDrawingQuestions = 0
	summary.OpenMeetingQuestions = 0
	summary.OpenSettlementQuestions = 0
	summary.OpenCrewRequests = 0
	summary.NextCrewRequest = nil
	summary.WeeklyReport = nil
	summary.WaitingSince = nil
	summary.OpenCrewIssues = 0
	summary.WaitingCrewIssues = 0
	summary.CrewChangeDrafts = nil
	summary.ChangeDrafts = nil
	summary.OutdatedCreditQuotes = nil
	summary.CrewResultsToTell = nil
	summary.ChangeOrdersToShift = nil
	summary.SelectionsToRedo = 0
	summary.SelectionsToPrice = 0
	summary.SelectionPrices = nil
	summary.SelectionsToOrder = nil
	summary.SelectionDecisions = nil
	summary.UnsentShares = 0
	summary.UnsentEdits = 0
	summary.UnsentSharesBlocking = 0
	summary.NeedsToReview = 0
	summary.OutletsToReview = 0
	summary.OutletRemindsDue = 0
	summary.CabinetsToReview = 0
	summary.ListsAsked = nil
	summary.ProposalsAsked = nil
	summary.CabinetRemindsDue = 0
	summary.LightsToReview = 0
	summary.DoorsToReview = 0
	summary.AirconsToReview = 0
	summary.LightRemindsDue = 0
	summary.DoorRemindsDue = 0
	summary.AirconRemindsDue = 0
	summary.SizesToReview = 0
	summary.CrewPricesBack = 0
	summary.CrewPricesOpenIn = 0
	summary.WorkOrdersQuestioned = nil
	summary.CrewPayUnset = nil
	summary.CrewReschedules = nil
	summary.CrewFixes = nil
	summary.StandInAnswers = nil
	summary.CrewDatesUntold = nil
	summary.AddedAfterDone = nil
	summary.PendingCrewClaims = 0
	summary.OverdueCrewReports = 0
	summary.AppointmentRequests = 0
	summary.BillingReady = 0
	summary.DepositsOutstanding = 0
	summary.OverdueDeposits = 0
	summary.DepositsMissingRefundDate = 0
	summary.PaymentOverdueDays = 0
	summary.PaymentOverdueCount = 0
	summary.OverdueTransferReported = 0
	summary.PendingTransferReports = 0
	summary.FirstReportedMilestoneID = 0
	summary.ClientItemsDue = 0
	summary.MaterialOrdersOverdue = 0
	summary.MaterialOrdersLate = 0
	summary.DeliveriesToday = nil
	summary.MaterialOrdersBlocking = 0
	summary.DrawingsWaiting = 0
	summary.DrawingRemindsDue = 0
	summary.DrawingRemindsBlocking = 0
	summary.SelectionRemindsDue = 0
	summary.FeedbackDue = 0
	summary.InvoiceReady = 0
	summary.UnpaidLabor = 0
	summary.UnpaidLaborAmount = 0
	summary.UnpaidLaborScheduleID = 0
	summary.CrewInsuranceDue = 0
	summary.CrewInsuranceContactIDs = nil
	summary.DelayRisks = nil
	summary.CrewReadiness = nil
	summary.KeysToCollect = nil
	summary.NoticeOutdated = false
	summary.UnseenDrawings = nil
	summary.UnseenCrewChanges = nil
	summary.CrewDoneToConfirm = 0
	summary.DesignStepsDue = nil
	summary.PayablesDue = 0
	summary.PayablesDueAmount = 0
	summary.PayablesDueOn = ""
	summary.ProfitDrop = nil
	return summary
}

func caseCareGuides(guides []store.CareGuide, warrantyItems []store.WarrantyItem, schedule []shareScheduleItem, quote *store.Quote) []store.CareGuide {
	trades := make([]string, 0, len(warrantyItems)+len(schedule))
	for _, item := range warrantyItems {
		trades = append(trades, item.Trade)
	}
	for _, item := range schedule {
		trades = append(trades, item.Trade)
	}
	if quote != nil {
		for _, item := range quote.Items {
			trades = append(trades, item.Trade)
		}
	}
	return store.CareGuidesForTrades(guides, trades)
}

func confirmedSelections(selections []store.Selection) []store.Selection {
	confirmed := []store.Selection{}
	for _, selection := range selections {
		if selection.Status == store.SelectionConfirmed {
			confirmed = append(confirmed, selection)
		}
	}
	return store.SelectionsForClient(confirmed)
}

type progressSchedule struct {
	All       []shareScheduleItem
	Upcoming  []shareScheduleItem
	WeekAhead []shareWeekDay

	assignments []store.CrewAssignment
}

func (a *api) caseSchedule(ctx context.Context, c store.Case) (progressSchedule, error) {
	assignments, err := a.store.AssignmentsOfCases(ctx, []int64{c.ID})
	if err != nil {
		return progressSchedule{}, err
	}
	today := a.store.Now().In(taipei)
	from := today.Format(time.DateOnly)
	to := today.AddDate(0, 0, progressScheduleDays).Format(time.DateOnly)
	plan := progressSchedule{All: []shareScheduleItem{}, Upcoming: []shareScheduleItem{}, assignments: assignments}
	for _, assignment := range assignments {
		item := shareScheduleItem{Trade: assignment.Trade, StartsOn: assignment.StartsOn, EndsOn: assignment.EndsOn}
		plan.All = append(plan.All, item)
		if assignment.EndsOn >= from && assignment.StartsOn <= to {
			plan.Upcoming = append(plan.Upcoming, item)
		}
	}
	plan.WeekAhead = weekAhead(c, assignments, today)
	return plan, nil
}

func (a *api) confirmShare(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	var request confirmRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	by := requester(r, request.Name)
	by.Signature, by.Seen = request.Signature, request.Seen
	var err error
	switch link.Kind {
	case store.ShareQuote:
		_, err = a.store.ConfirmQuote(r.Context(), link.TargetID, by)
	case store.ShareChangeOrder:
		_, err = a.store.DecideChangeOrder(r.Context(), link.TargetID, true, "", by)
	case store.ShareAcceptance:
		err = a.store.AcceptCase(r.Context(), link.CaseID, by)
	case store.ShareHandover:
		err = a.store.SignHandover(r.Context(), link.CaseID, by)
	case store.ShareSelections:
		err = a.store.ConfirmSelections(r.Context(), link.CaseID, by, store.SelectionAnswers{Choices: request.Choices, Replies: request.Replies, Seen: request.Seen})
	case store.ShareMeeting:
		_, err = a.store.ConfirmMeeting(r.Context(), link.TargetID, by)
	case store.ShareCrew:
		_, err = a.store.ConfirmCrewAssignment(r.Context(), link.TargetID, by)
	case store.ShareSettlement:
		err = a.store.ConfirmSettlement(r.Context(), link.TargetID, by)
	case store.ShareDrawingApproval:
		err = a.store.ConfirmDocumentApproval(r.Context(), link.TargetID, by)
	case store.ShareDesignAgreement:
		err = a.store.SignDesignAgreement(r.Context(), link.TargetID, by)
	case store.ShareConstructionContract:
		err = a.store.SignConstructionContract(r.Context(), link.TargetID, by)
	default:
		writeError(w, http.StatusBadRequest, "not_confirmable", "這個連結不需要確認")
		return
	}
	if err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) rejectShare(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	var request rejectRequest
	if !decodeJSON(w, r, &request) {
		return
	}
	if link.Kind != store.ShareChangeOrder {
		writeError(w, http.StatusBadRequest, "not_rejectable", "這個連結不能退回")
		return
	}
	if _, err := a.store.DecideChangeOrder(r.Context(), link.TargetID, false, request.Reason, requester(r, request.Name)); err != nil {
		writeStoreError(w, err)
		return
	}
	view, err := a.buildShareView(r.Context(), link)
	respond(w, http.StatusOK, view, err)
}

func (a *api) getSharePhoto(w http.ResponseWriter, r *http.Request) {
	link, ok := a.resolve(w, r)
	if !ok {
		return
	}
	id, ok := pathID(w, r, "id")
	if !ok {
		return
	}
	photo, err := a.store.GetPhoto(r.Context(), id)
	if err != nil || !a.sharePhotoVisible(r.Context(), link, photo) {
		writeError(w, http.StatusNotFound, "not_found", "找不到照片")
		return
	}
	a.servePhoto(w, r, photo)
}

func photoVisible(link store.ShareLink, photo store.Photo) bool {
	if link.Kind == store.SharePeer {
		return photo.CaseID == link.CaseID && !photo.InOwnLog && photo.TransferMilestoneID == nil
	}
	if link.Kind == store.ShareCrew && photo.CrewClaimAssignmentID != nil && *photo.CrewClaimAssignmentID == link.TargetID {
		return photo.CaseID == link.CaseID
	}
	if photo.CaseID != link.CaseID || photo.ExpenseID != nil {
		return false
	}
	if photo.TransferMilestoneID != nil {
		return link.Kind == store.ShareSettlement || (link.Kind == store.SharePayment && *photo.TransferMilestoneID == link.TargetID)
	}
	switch link.Kind {
	case store.ShareChangeOrder:
		return photo.ChangeOrderID != nil && *photo.ChangeOrderID == link.TargetID
	case store.ShareProgress:
		return (photo.SiteLogID != nil && !photo.FromIntake && !photo.InOwnLog) || photo.ClientUpload
	case store.ShareAcceptance:
		return photo.PunchItemID != nil || photo.ForDefectReport
	case store.ShareSelections:
		return photo.SelectionID != nil
	case store.ShareCrew:
		return (photo.CrewID != nil && *photo.CrewID == link.TargetID) ||
			(photo.CrewRequestAssignmentID != nil && *photo.CrewRequestAssignmentID == link.TargetID) ||
			(photo.CrewHandoffID != nil && *photo.CrewHandoffID == link.TargetID) ||
			(photo.CrewReworkID != nil && *photo.CrewReworkID == link.TargetID) ||
			(photo.CrewIssueAssignmentID != nil && *photo.CrewIssueAssignmentID == link.TargetID) ||
			(photo.CrewItemAssignmentID != nil && *photo.CrewItemAssignmentID == link.TargetID)
	default:
		return false
	}
}

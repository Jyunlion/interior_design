package samplecase

import (
	"context"
	"fmt"
	"maps"
	"slices"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
	"github.com/Jyunlion/interior_design/backend/internal/store"
)

func (s *story) listNeeds(ctx context.Context) error {
	s.on(-61, 11, 0)
	if _, err := s.AddNeeds(ctx, s.CaseID, store.NeedsInput{Needs: needs}); err != nil {
		return err
	}
	if err := s.sendAndOpen(ctx, store.ShareNeeds, s.CaseID); err != nil {
		return err
	}
	shown, err := s.ClientNeeds(ctx, s.CaseID)
	if err != nil {
		return err
	}
	s.on(-60, 20, 10)
	return s.ConfirmNeeds(ctx, s.CaseID, s.client, store.NeedsReply{Seen: shown.Seen})
}

func (s *story) planDesign(ctx context.Context) error {
	s.on(-61, 11, 30)
	schedule, err := s.StartDesignSteps(ctx, s.CaseID, store.DesignStepsStartInput{StartOn: s.days.on(-58)})
	if err != nil {
		return err
	}
	steps := make([]int64, len(schedule.Steps))
	for i, step := range schedule.Steps {
		steps[i] = step.ID
	}
	s.on(-32, 21, 0)
	_, err = s.SetDesignStepsDone(ctx, s.CaseID, store.DesignStepsDoneInput{StepIDs: steps, Done: true})
	return err
}

func (s *story) arrangeNeeds(ctx context.Context) error {
	s.on(-47, 10, 0)
	list, err := s.CaseNeeds(ctx, s.CaseID)
	if err != nil {
		return err
	}
	statuses := map[int64]store.NeedStatusInput{}
	for _, need := range list.Needs {
		statuses[need.ID] = store.NeedStatusInput{Status: store.NeedPlanned}
		if need.Text == guestBedNeed {
			statuses[need.ID] = store.NeedStatusInput{Status: store.NeedSkipped, Reason: guestBedSkipped}
		}
	}
	_, err = s.SetNeedStatuses(ctx, s.CaseID, statuses)
	return err
}

func (s *story) askItemSizes(ctx context.Context) error {
	s.on(-46, 10, 0)
	names := slices.Sorted(maps.Keys(itemSizes))
	items, err := s.AskClientItemSizes(ctx, s.CaseID, store.ClientItemsAskInput{Names: names})
	if err != nil {
		return err
	}
	if _, err := s.RecordClientSizesAsked(ctx, s.CaseID); err != nil {
		return err
	}
	s.on(-45, 20, 40)
	used := store.ClientItemSizesUsedInput{Used: true}
	for _, item := range items {
		answered, err := s.ReplyClientItemSize(ctx, s.CaseID, item.ID, store.ClientItemSizeReplyInput{ClientItemSpec: itemSizes[item.Name], Seen: item.Size.Revision})
		if err != nil {
			return err
		}
		used.Items = append(used.Items, store.SeenClientItemSize{ID: item.ID, Seen: answered.Size.Revision})
	}
	s.on(-44, 9, 30)
	_, err = s.MarkClientItemSizesUsed(ctx, s.CaseID, used)
	return err
}

func (s *story) measure(ctx context.Context) error {
	s.on(-58, 15, 0)
	_, err := s.ReplaceMeasurements(ctx, s.CaseID, measurements)
	return err
}

func (s *story) propose(ctx context.Context) error {
	s.on(-50, 16, 0)
	proposal, err := s.CreateProposal(ctx, s.CaseID, proposalOf(s.pictures))
	if err != nil {
		return err
	}
	if _, err := s.SendProposal(ctx, proposal.ID); err != nil {
		return err
	}
	if err := s.sendAndOpen(ctx, store.ShareProposal, proposal.ID); err != nil {
		return err
	}
	s.on(-48, 21, 5)
	chosen := proposal.Options[0]
	return s.ReplyProposal(ctx, proposal.ID, store.ProposalReplyInput{
		Name: clientName, OptionID: chosen.ID, Comment: "很喜歡綠色主牆，就照這個方向。",
		Reactions: []store.ProposalReactionInput{{ItemID: chosen.Sections[0].Items[0].ID, Reaction: store.ProposalLiked}},
	}, s.client)
}

func proposalOf(pictures map[string]int64) store.ProposalInput {
	picture := func(name, title string) []store.ProposalItemInput {
		return []store.ProposalItemInput{{PhotoID: pictures[name], Title: title}}
	}
	oak := store.ProposalColor{Name: "橡木", Hex: "#d3ab7a"}
	green := store.ProposalColor{Name: "霧綠", Hex: "#6b8677"}
	white := store.ProposalColor{Name: "暖白", Hex: "#f3efe5"}
	living := picture("living-oak", "客廳示意圖")
	living[0].Cover = true
	return store.ProposalInput{
		Title: "全室設計提案",
		Options: []store.ProposalOptionInput{
			{Name: "橡木與綠", Description: "橡木地板配霧綠主牆，用間接光把天花拉高。", Sections: []store.ProposalSectionInput{
				{Name: "客廳", Description: "主牆右側做橡木格柵，藏門也藏線。", Colors: []store.ProposalColor{green, oak, white}, Items: living},
				{Name: "廚房", Description: "中島面向窗，早餐、寫作業都在這裡。", Colors: []store.ProposalColor{green, oak}, Items: picture("kitchen", "廚房與中島示意圖")},
				{Name: "主臥", Description: "床頭板帶光，衣櫃做到頂。", Colors: []store.ProposalColor{oak, white}, Items: picture("bedroom", "主臥示意圖")},
			}},
			{Name: "灰階", Description: "清水模牆面配軌道燈，線條俐落。", Sections: []store.ProposalSectionInput{
				{Name: "客廳", Colors: []store.ProposalColor{{Name: "水泥灰", Hex: "#b9bfbf"}, {Name: "炭灰", Hex: "#4b5659"}}, Items: picture("living-grey", "客廳示意圖")},
			}},
		},
	}
}

func (s *story) quote(ctx context.Context) error {
	s.on(-42, 14, 0)
	quote, err := s.CreateQuote(ctx, s.CaseID, store.QuoteCopy{})
	if err != nil {
		return err
	}
	discount, noTax := int64(quoteDiscount), 0
	quote, err = s.UpdateQuoteItems(ctx, quote.ID, store.QuoteUpdate{Items: slices.Clone(quoteItems), Discount: &discount, TaxRate: &noTax, Exclusions: quoteExclusions})
	if err != nil {
		return err
	}
	payments, err := s.splitPayments(ctx, quote.Total)
	if err != nil {
		return err
	}
	if _, err := s.SendQuote(ctx, quote.ID); err != nil {
		return err
	}
	if err := s.sendAndOpen(ctx, store.ShareQuote, quote.ID); err != nil {
		return err
	}
	s.on(-40, 20, 30)
	if _, err := s.ConfirmQuote(ctx, quote.ID, s.signed()); err != nil {
		return err
	}
	return s.receiveFirstInstallment(ctx, payments[0])
}

func (s *story) splitPayments(ctx context.Context, total int64) ([]store.PaymentMilestone, error) {
	templates := make([]domain.MilestoneTemplate, len(installments))
	for i, part := range installments {
		templates[i] = domain.MilestoneTemplate{Name: part.name, Percent: part.percent}
	}
	inputs := make([]store.MilestoneInput, len(installments))
	for i, part := range domain.SplitByTemplate(total, templates) {
		inputs[i] = store.MilestoneInput{Name: part.Name, Amount: part.Amount, PercentMilli: templates[i].Percent * domain.MilliPercent}
	}
	return s.ReplacePayments(ctx, s.CaseID, inputs)
}

func (s *story) billByProgress(ctx context.Context) error {
	payments, err := s.ListPayments(ctx, s.CaseID)
	if err != nil {
		return err
	}
	for i, part := range installments {
		if part.trigger.Kind == domain.BillingTriggerNone {
			continue
		}
		if _, err := s.SetMilestoneTrigger(ctx, payments[i].ID, part.trigger); err != nil {
			return err
		}
	}
	return nil
}

func (s *story) receiveFirstInstallment(ctx context.Context, first store.PaymentMilestone) error {
	s.on(-39, 10, 0)
	if err := s.requestPayment(ctx, first.ID, ""); err != nil {
		return err
	}
	s.on(-37, 13, 20)
	_, err := s.MarkPaid(ctx, first.ID, store.PaymentInput{PaidAmount: first.Amount, PaidOn: s.days.on(-37), Method: store.PaymentMethodTransfer, AccountLast5: "00000"})
	return err
}

func (s *story) requestPayment(ctx context.Context, id int64, dueOn string) error {
	if _, err := s.RequestPayment(ctx, id, store.PaymentDueInput{DueOn: dueOn}); err != nil {
		return err
	}
	return s.sendAndOpen(ctx, store.SharePayment, id)
}

func (s *story) requestSecondInstallment(ctx context.Context) error {
	s.on(-4, 16, 30)
	payments, err := s.ListPayments(ctx, s.CaseID)
	if err != nil {
		return err
	}
	return s.requestPayment(ctx, payments[1].ID, s.days.on(3))
}

func (s *story) listOutlets(ctx context.Context) error {
	s.on(-36, 11, 0)
	listed, err := s.AddOutlets(ctx, s.CaseID, store.OutletsInput{Outlets: outlets})
	if err != nil {
		return err
	}
	for _, outlet := range listed.Outlets {
		s.placed[planItem{store.PlanOutlet, outlet.Space, outlet.Kind, outlet.Purpose}] = outlet.ID
	}
	if err := s.sendAndOpen(ctx, store.ShareOutlets, s.CaseID); err != nil {
		return err
	}
	shown, err := s.ClientOutlets(ctx, s.CaseID)
	if err != nil {
		return err
	}
	s.on(-34, 21, 0)
	return s.ConfirmOutlets(ctx, s.CaseID, s.client, store.OutletsReply{Seen: shown.Seen})
}

func (s *story) listCabinets(ctx context.Context) error {
	s.on(-34, 21, 30)
	listed, err := s.AddCabinets(ctx, s.CaseID, store.CabinetsInput{Cabinets: cabinets})
	if err != nil {
		return err
	}
	for _, cabinet := range listed.Cabinets {
		s.placed[planItem{kind: store.PlanCabinet, space: cabinet.Space, name: cabinet.Name}] = cabinet.ID
	}
	if err := s.sendAndOpen(ctx, store.ShareCabinets, s.CaseID); err != nil {
		return err
	}
	shown, err := s.ClientCabinets(ctx, s.CaseID)
	if err != nil {
		return err
	}
	s.on(-32, 20, 15)
	return s.ConfirmCabinets(ctx, s.CaseID, s.client, store.CabinetsReply{Seen: shown.Seen})
}

func (s *story) chooseMaterials(ctx context.Context) error {
	s.on(-31, 14, 0)
	if err := s.offer(ctx, materials, nil); err != nil {
		return err
	}
	s.on(-30, 12, 40)
	if err := s.confirmMaterials(ctx); err != nil {
		return err
	}
	return s.supplyMaterials(ctx)
}

func (s *story) offer(ctx context.Context, options []material, leadDays *int) error {
	choices := make([]store.NewSelectionInput, len(options))
	for i, option := range options {
		choices[i] = store.NewSelectionInput{SelectionInput: option.choice, LeadDays: leadDays}
		choices[i].PhotoIDs = []int64{s.pictures[option.picture]}
	}
	ids, err := s.CreateSelections(ctx, s.CaseID, choices)
	if err != nil {
		return err
	}
	for i, option := range options {
		s.chosen[option.picture] = ids[i]
		s.placed[planItem{kind: store.PlanSelection, space: option.choice.Location, name: option.choice.Item}] = ids[i]
	}
	return s.sendAndOpen(ctx, store.ShareSelections, s.CaseID)
}

func (s *story) offerCounters(ctx context.Context) error {
	s.on(-2, 14, 0)
	leadDays := counterLeadDays
	return s.offer(ctx, counterOptions, &leadDays)
}

func (s *story) finishSurfaces(ctx context.Context) error {
	s.on(-29, 14, 0)
	input := store.SurfacesInput{}
	for _, listed := range surfaces {
		finishes := []store.SurfaceFinishSpec{{SelectionID: s.chosen[listed.material], Skipped: listed.material == ""}}
		for _, part := range listed.parts {
			finishes = append(finishes, store.SurfaceFinishSpec{Part: part.name, WidthCm: part.widthCm, HeightCm: part.heightCm, SelectionID: s.chosen[part.material]})
		}
		input.Surfaces = append(input.Surfaces, store.SurfaceInput{Space: listed.space, Surface: listed.surface, Finishes: finishes})
	}
	_, err := s.SaveSurfaces(ctx, s.CaseID, input)
	return err
}

func (s *story) confirmMaterials(ctx context.Context) error {
	selections, err := s.ListSelections(ctx, s.CaseID)
	if err != nil {
		return err
	}
	answers := store.SelectionAnswers{}
	for _, shown := range store.SelectionsForClient(selections) {
		answers.Choices = append(answers.Choices, shown.ID)
		answers.Seen = append(answers.Seen, shown.Fingerprint)
	}
	return s.ConfirmSelections(ctx, s.CaseID, s.client, answers)
}

func (s *story) supplyMaterials(ctx context.Context) error {
	s.on(-29, 10, 0)
	brought, arrivals := store.SelectionCrewSuppliedInput{Supplied: true}, map[int64]int{}
	for _, material := range materials {
		selectionID := s.chosen[material.picture]
		if material.supply == crewBrings {
			brought.SelectionIDs = append(brought.SelectionIDs, selectionID)
			continue
		}
		order, err := s.CreateMaterialOrder(ctx, s.CaseID, store.MaterialOrderInput{Item: material.orderName(), Vendor: material.vendor, Trade: material.choice.Trade,
			OrderedOn: s.days.on(-29), ExpectedOn: s.days.on(material.arrives), SelectionID: &selectionID})
		if err != nil {
			return err
		}
		if material.supply == arrivedOnSite {
			arrivals[order.ID] = material.arrives
		}
	}
	if err := s.SetSelectionsCrewSupplied(ctx, s.CaseID, brought); err != nil {
		return err
	}
	for id, day := range arrivals {
		s.on(day, 11, 0)
		if _, err := s.MarkMaterialOrderArrived(ctx, id); err != nil {
			return err
		}
	}
	return nil
}

func (m material) orderName() string {
	if m.choice.Location == "全室" {
		return m.choice.Item
	}
	return m.choice.Location + m.choice.Item
}

func (s *story) drawPlans(ctx context.Context) error {
	s.on(-46, 15, 0)
	layout, err := s.addDrawing(ctx, "plan-layout", store.DocumentInput{Title: "平面配置圖", ClientVisible: true})
	if err != nil {
		return err
	}
	if err := s.approveDrawing(ctx, layout.ID, -45); err != nil {
		return err
	}
	s.drawings["layout"] = layout
	s.on(-33, 15, 0)
	electric, err := s.addDrawing(ctx, "plan-electric", store.DocumentInput{Title: "插座、開關與燈具圖", Trades: []string{"水電", "燈具"}})
	s.drawings["electric"] = electric
	return err
}

func (s *story) redrawLayout(ctx context.Context) error {
	s.on(-9, 16, 0)
	if err := s.placePins(ctx, "layout", firstLayoutMarks); err != nil {
		return err
	}
	s.on(-8, 11, 0)
	layout, err := s.addDrawing(ctx, "plan-layout-bench", store.DocumentInput{GroupID: s.drawings["layout"].GroupID, Note: "客廳窗邊加收納臥榻，其他沒有變", ClientVisible: true, AffectsCrews: true, RevisionTrades: []string{"木作"}})
	if err != nil {
		return err
	}
	if err := s.approveDrawing(ctx, layout.ID, -7); err != nil {
		return err
	}
	s.drawings["layout"] = layout
	s.on(-6, 9, 20)
	carpenter, err := s.GetCrewAssignment(ctx, s.crews["木作"])
	if err != nil {
		return err
	}
	return s.ConfirmDrawingView(ctx, carpenter, layout.ID, store.Requester{Name: carpenter.CrewName})
}

func (s *story) addDrawing(ctx context.Context, picture string, input store.DocumentInput) (store.CaseDocument, error) {
	file, err := files.Open("photos/" + picture + ".png")
	if err != nil {
		return store.CaseDocument{}, fmt.Errorf("open drawing: %w", err)
	}
	defer func() { _ = file.Close() }()
	input.Category, input.ContentType = store.DocumentDrawing, "image/png"
	return s.SaveDocument(ctx, s.CaseID, input, file)
}

func (s *story) approveDrawing(ctx context.Context, id int64, day int) error {
	if _, err := s.RequestDocumentApproval(ctx, id); err != nil {
		return err
	}
	if err := s.sendAndOpen(ctx, store.ShareDrawingApproval, id); err != nil {
		return err
	}
	s.on(day, 20, 0)
	return s.ConfirmDocumentApproval(ctx, id, s.signed())
}

func (s *story) markPlans(ctx context.Context) error {
	s.on(-2, 15, 0)
	if err := s.updateLayoutPins(ctx); err != nil {
		return err
	}
	if err := s.placePins(ctx, "electric", electricMarks); err != nil {
		return err
	}
	return s.showCrewsTheMarks(ctx)
}

func (s *story) placePins(ctx context.Context, drawing string, marks []planMark) error {
	pins := make([]store.PlanPinInput, len(marks))
	for i, mark := range marks {
		x, y := mark.onSheet()
		pins[i] = store.PlanPinInput{Kind: mark.kind, X: x, Y: y}
		if mark.kind == store.PlanNote {
			pins[i].Note = mark.name
		} else {
			pins[i].ItemID = s.placed[mark.planItem]
		}
	}
	id := s.drawings[drawing].ID
	if _, err := s.AddPlanPins(ctx, id, pins); err != nil {
		return err
	}
	return s.FinishPlacingPins(ctx, id)
}

func (s *story) updateLayoutPins(ctx context.Context) error {
	layout := s.drawings["layout"]
	plan, err := s.DrawingPlan(ctx, s.CaseID, layout.GroupID)
	if err != nil {
		return err
	}
	wall := s.placed[mainWallMark.planItem]
	for _, pin := range plan.Marks {
		switch {
		case pin.Note == chairNote:
			_, err = s.DeletePlanPin(ctx, pin.ID)
		case pin.Kind == store.PlanSelection && pin.ItemID == wall:
			x, y := mainWallMark.onSheet()
			_, err = s.ChangePlanPin(ctx, pin.ID, store.PlanPinChangeInput{X: x, Y: y})
		}
		if err != nil {
			return err
		}
	}
	if err := s.placePins(ctx, "layout", laterLayoutMarks); err != nil {
		return err
	}
	_, err = s.MarkPlanPinsChecked(ctx, layout.ID)
	return err
}

func (s *story) showCrewsTheMarks(ctx context.Context) error {
	for _, visit := range crewVisits {
		if !visit.linked {
			continue
		}
		assignment, err := s.GetCrewAssignment(ctx, s.crews[visit.trade])
		if err != nil {
			return err
		}
		if update := assignment.CrewUpdate(); update != nil {
			if err := s.MarkCrewContentSeen(ctx, assignment.ID, update.Seen); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *story) promiseHandover(ctx context.Context) error {
	s.on(-2, 16, 0)
	for _, item := range handoverItems {
		if _, err := s.CreateHandoverItem(ctx, s.CaseID, item); err != nil {
			return err
		}
	}
	return nil
}

func (s *story) schedule(ctx context.Context) error {
	for _, visit := range crewVisits {
		if err := s.scheduleCrew(ctx, visit); err != nil {
			return err
		}
	}
	return nil
}

func (s *story) scheduleCrew(ctx context.Context, visit crewVisit) error {
	s.on(-28, 10, 0)
	input := store.CrewAssignmentInput{Trade: visit.trade, CrewName: visit.crew, StartsOn: s.days.on(visit.from), EndsOn: s.days.on(visit.to), Note: visit.note, Standards: visit.standards}
	if visit.agreedPay > 0 {
		input.AgreedPay = &visit.agreedPay
	}
	assignment, err := s.CreateCrewAssignment(ctx, s.CaseID, input)
	if err != nil {
		return err
	}
	s.crews[visit.trade] = assignment.ID
	if visit.linked {
		if err := s.sendAndOpen(ctx, store.ShareCrew, assignment.ID); err != nil {
			return err
		}
		_, err = s.ConfirmCrewAssignment(ctx, assignment.ID, store.Requester{Name: visit.crew})
		return err
	}
	if visit.to >= 0 {
		return nil
	}
	return s.finishVisit(ctx, assignment.ID, visit)
}

func (s *story) finishVisit(ctx context.Context, id int64, visit crewVisit) error {
	s.on(visit.to, 16, 45)
	if _, err := s.ReportCrewDone(ctx, id, store.CrewDoneInput{Name: visit.crew}); err != nil {
		return err
	}
	if _, err := s.SetCrewDoneConfirmed(ctx, id, store.CrewDoneConfirmInput{Confirmed: true}); err != nil {
		return err
	}
	paidOn := s.days.on(visit.to)
	_, err := s.CreateExpense(ctx, s.CaseID, store.ExpenseInput{SpentOn: paidOn, Payee: visit.crew, Trade: visit.trade, Amount: visit.agreedPay, Note: "工錢", Paid: true, PaidOn: paidOn})
	return err
}

func (s *story) meet(ctx context.Context) error {
	s.on(-12, 17, 0)
	meeting, err := s.CreateMeeting(ctx, s.CaseID, store.MeetingInput{
		HeldOn: s.days.on(-12), Title: "工地會勘", Attendees: clientName + "、設計師",
		Body: "1. 客廳窗邊加做收納臥榻，另開變更單。\n2. 浴室壁磚從窗邊開始排，切磚放在門後。\n3. 主牆霧綠先試色，看過再刷整面。",
	})
	if err != nil {
		return err
	}
	if _, err := s.SendMeeting(ctx, meeting.ID); err != nil {
		return err
	}
	if err := s.sendAndOpen(ctx, store.ShareMeeting, meeting.ID); err != nil {
		return err
	}
	s.on(-11, 9, 30)
	_, err = s.ConfirmMeeting(ctx, meeting.ID, s.client)
	return err
}

func (s *story) changeOrder(ctx context.Context) error {
	s.on(-10, 15, 0)
	order, err := s.CreateChangeOrder(ctx, s.CaseID, store.ChangeOrderInput{Title: "客廳窗邊加做收納臥榻", Reason: "會勘時業主想在窗邊多一個坐的地方，下面可以收玩具。", Items: slices.Clone(changeOrderItems), ReplyDays: 5})
	if err != nil {
		return err
	}
	if _, err := s.SendChangeOrder(ctx, order.ID); err != nil {
		return err
	}
	if err := s.sendAndOpen(ctx, store.ShareChangeOrder, order.ID); err != nil {
		return err
	}
	s.on(-9, 20, 50)
	_, err = s.DecideChangeOrder(ctx, order.ID, true, "", s.signed())
	return err
}

func (s *story) logSite(ctx context.Context) error {
	for _, log := range siteLogs {
		s.on(log.day, 17, 20)
		if _, err := s.CreateSiteLog(ctx, s.CaseID, store.SiteLogInput{LogDate: s.days.on(log.day), Summary: log.summary, ConcealedWork: log.covered, PhotoIDs: []int64{s.pictures[log.picture]}}); err != nil {
			return err
		}
	}
	return nil
}

func (s *story) findDefect(ctx context.Context) error {
	s.on(-1, 17, 40)
	_, err := s.CreatePunchItem(ctx, s.CaseID, store.PunchItemInput{Location: "浴室門邊", Description: "壁磚缺一小角，要換一片", Trade: "泥作", PhotoIDs: []int64{s.pictures["tile-chip"]}})
	return err
}

func (s *story) reportWeek(ctx context.Context) error {
	s.on(-2, 18, 30)
	_, token, err := s.SendWeeklyReport(ctx, s.CaseID, store.WeeklyReportInput{
		Photos: []store.WeeklyReportPhotoInput{{PhotoID: s.pictures["carpentry-frame"], Caption: "客廳天花骨架"}, {PhotoID: s.pictures["bath-tiles"], Caption: "浴室壁磚"}},
		Words:  "天花的骨架出來了，下週就看得到客廳的樣子。",
		Done:   "浴室壁磚、廚房地磚貼完\n木作進場，客廳天花骨架完成",
		Coming: "天花封板\n窗邊臥榻開始做",
	})
	if err != nil {
		return err
	}
	if err := s.RecordShareLinkSent(ctx, token); err != nil {
		return err
	}
	_, err = s.RecordShareOpen(ctx, token)
	return err
}

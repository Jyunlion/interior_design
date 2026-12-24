package samplecase

import (
	"context"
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
	if _, err := s.AddOutlets(ctx, s.CaseID, store.OutletsInput{Outlets: outlets}); err != nil {
		return err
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
	if _, err := s.AddCabinets(ctx, s.CaseID, store.CabinetsInput{Cabinets: cabinets}); err != nil {
		return err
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
	chosen := map[string]int64{}
	for _, material := range materials {
		choice := material.choice
		choice.PhotoIDs = []int64{s.pictures[material.picture]}
		selection, err := s.CreateSelection(ctx, s.CaseID, store.NewSelectionInput{SelectionInput: choice})
		if err != nil {
			return err
		}
		chosen[material.picture] = selection.ID
	}
	if err := s.sendAndOpen(ctx, store.ShareSelections, s.CaseID); err != nil {
		return err
	}
	s.on(-30, 12, 40)
	if err := s.confirmMaterials(ctx); err != nil {
		return err
	}
	s.on(-29, 10, 0)
	if err := s.SetSelectionsCrewSupplied(ctx, s.CaseID, store.SelectionCrewSuppliedInput{SelectionIDs: []int64{chosen["swatch-paint"]}, Supplied: true}); err != nil {
		return err
	}
	return s.orderMaterials(ctx, chosen["swatch-tile"], chosen["swatch-oak"])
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

func (s *story) orderMaterials(ctx context.Context, tile, floor int64) error {
	arrived, err := s.CreateMaterialOrder(ctx, s.CaseID, store.MaterialOrderInput{Item: "浴室壁磚", Vendor: "磁磚行（範例）", Trade: "泥作", OrderedOn: s.days.on(-29), ExpectedOn: s.days.on(-15), SelectionID: &tile})
	if err != nil {
		return err
	}
	if _, err := s.CreateMaterialOrder(ctx, s.CaseID, store.MaterialOrderInput{Item: "木地板 15 坪", Vendor: "地板廠商（範例）", Trade: "地板", OrderedOn: s.days.on(-29), ExpectedOn: s.days.on(12), SelectionID: &floor}); err != nil {
		return err
	}
	s.on(-15, 11, 0)
	_, err = s.MarkMaterialOrderArrived(ctx, arrived.ID)
	return err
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

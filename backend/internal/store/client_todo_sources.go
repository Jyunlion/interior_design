package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
)

type ClientTodoSources struct {
	Case            Case
	Quotes          []Quote
	ChangeOrders    []ChangeOrder
	Payments        []PaymentMilestone
	DesignFees      []PaymentMilestone
	Advances        []PaymentMilestone
	Selections      []Selection
	SelectionsShare SelectionsShare
	Meetings        []MeetingNote
	PunchItems      []PunchItem
	AcceptanceShare AcceptanceShare
	Settlement      *PendingSettlement
	ClientTasks     []Todo
	Drawings        []PendingDocumentApproval
	ClientItems     []ClientItem
	Handover        HandoverShare
	Proposals       []ProposalBrief

	DesignAgreements []DesignAgreementBrief
	Contracts        []ConstructionContractBrief
	NeedsShare       ListShare
	OutletsShare     ListShare
	CabinetsShare    ListShare
	LightsShare      ListShare
	DoorsShare       ListShare
	AirconsShare     ListShare
	SizesShare       SizesShare
}

func (s *Store) ClientTodoSourcesForCases(ctx context.Context, cases []Case) (map[int64]*ClientTodoSources, error) {
	sources := make(map[int64]*ClientTodoSources, len(cases))
	ids := make([]int64, 0, len(cases))
	for _, c := range cases {
		sources[c.ID] = &ClientTodoSources{Case: c}
		ids = append(ids, c.ID)
	}
	if len(ids) == 0 {
		return sources, nil
	}
	loaders := []func(context.Context, []int64, map[int64]*ClientTodoSources) error{
		s.batchQuotes, s.batchChangeOrders, s.batchMilestones, s.batchSelections, s.batchMeetings, s.batchPunchItems, s.batchCaseShareTokens, s.batchSettlements, s.batchClientTasks, s.batchDrawingApprovals, s.batchClientItems,
	}
	steps := make([]func(context.Context) error, len(loaders))
	for i, load := range loaders {
		steps[i] = func(ctx context.Context) error { return load(ctx, ids, sources) }
	}
	if err := s.concurrently(ctx, steps...); err != nil {
		return nil, err
	}
	return sources, nil
}

func eachRow(ctx context.Context, q queryer, label, query string, args []any, scan func(rowScanner) error) error {
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("batch %s: %w", label, err)
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		if err := scan(rows); err != nil {
			return fmt.Errorf("scan batch %s: %w", label, err)
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate batch %s: %w", label, err)
	}
	return nil
}

func (s *Store) batchQuotes(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	return eachRow(ctx, s.db, "quotes", `SELECT `+quoteColumns+` FROM quotes WHERE case_id = ANY(?) ORDER BY case_id, version DESC`, []any{ids},
		func(row rowScanner) error {
			quote, err := scanQuote(row)
			if err == nil {
				sources[quote.CaseID].Quotes = append(sources[quote.CaseID].Quotes, quote)
			}
			return err
		})
}

func (s *Store) batchChangeOrders(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	return eachRow(ctx, s.db, "change orders", `SELECT `+changeOrderColumns+` FROM change_orders WHERE case_id = ANY(?) ORDER BY case_id, number DESC`, []any{ids},
		func(row rowScanner) error {
			order, err := scanChangeOrder(row)
			if err == nil {
				sources[order.CaseID].ChangeOrders = append(sources[order.CaseID].ChangeOrders, order)
			}
			return err
		})
}

func (s *Store) batchMilestones(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	now := s.Now()
	var reports map[int64][]TransferReport
	var dismissed map[int64]*DismissedTransferReport
	var milestones []PaymentMilestone
	err := s.concurrently(ctx,
		func(ctx context.Context) error {
			var err error
			reports, err = pendingTransferReports(ctx, s.db, `m.case_id = ANY(?)`, ids)
			return err
		},
		func(ctx context.Context) error {
			var err error
			dismissed, err = s.recentDismissedReports(ctx, `m.case_id = ANY(?)`, ids)
			return err
		},
		func(ctx context.Context) error {
			return eachRow(ctx, s.db, "payments",
				`SELECT `+milestoneColumns+milestoneFrom+` WHERE m.case_id = ANY(?) ORDER BY m.case_id, m.position`, []any{ids},
				func(row rowScanner) error {
					milestone, err := scanMilestone(row, now)
					if err == nil {
						milestones = append(milestones, milestone)
					}
					return err
				})
		})
	if err != nil {
		return err
	}
	for _, milestone := range milestones {
		if pending := reports[milestone.ID]; pending != nil {
			milestone.TransferReports = pending
		}
		milestone.DismissedReport = dismissed[milestone.ID]
		source := sources[milestone.CaseID]
		switch milestone.Kind {
		case MilestoneDesign:
			source.DesignFees = append(source.DesignFees, milestone)
		case MilestoneAdvance:
			source.Advances = append(source.Advances, milestone)
		default:
			source.Payments = append(source.Payments, milestone)
		}
	}
	return nil
}

func (s *Store) batchSelections(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	decisions := newSelectionDecisions()
	err := eachRow(ctx, s.db, "selections", `SELECT `+selectionColumns+selectionDecisionColumns+` FROM material_selections WHERE case_id = ANY(?) ORDER BY case_id, id`, []any{ids},
		func(row rowScanner) error {
			selection, err := decisions.scan(row)
			if err == nil {
				sources[selection.CaseID].Selections = append(sources[selection.CaseID].Selections, selection)
			}
			return err
		})
	for _, source := range sources {
		decisions.addTo(source.Selections)
	}
	return err
}

func (s *Store) batchMeetings(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	return eachRow(ctx, s.db, "meetings", `SELECT `+meetingColumns+` FROM meeting_notes WHERE case_id = ANY(?) ORDER BY case_id, held_on DESC, id DESC`, []any{ids},
		func(row rowScanner) error {
			note, err := scanMeeting(row)
			if err == nil {
				sources[note.CaseID].Meetings = append(sources[note.CaseID].Meetings, note)
			}
			return err
		})
}

func (s *Store) batchPunchItems(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	return eachRow(ctx, s.db, "punch items", `SELECT `+punchItemColumns+` FROM punch_items WHERE case_id = ANY(?) ORDER BY case_id, id`, []any{ids},
		func(row rowScanner) error {
			item, err := scanPunchItem(row)
			if err == nil {
				sources[item.CaseID].PunchItems = append(sources[item.CaseID].PunchItems, item)
			}
			return err
		})
}

func (s *Store) batchCaseShareTokens(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	return eachRow(ctx, s.db, "share tokens",
		`SELECT c.id, sel.token, sel.sent_at, c.selections_reminded_at, c.selections_remind_count,
		   acc.token, acc.sent_at, c.acceptance_reminded_at, c.acceptance_remind_count,
		   hand.token, hand.sent_at, c.handover_reminded_at, c.handover_remind_count, c.handover_signed_at,
		   (SELECT COUNT(*) FROM handover_items hi WHERE hi.case_id = c.id),
		   (SELECT COUNT(*) FROM handover_items hi WHERE hi.case_id = c.id AND hi.received_at IS NULL),
		   `+clientProposalBriefs+`, `+clientDesignAgreementBriefs+`, `+clientContractBriefs+`,
		   `+needList.shareColumns("need")+`, `+outletList.shareColumns("outlet")+`, `+cabinetList.shareColumns("cabinet")+`, `+lightList.shareColumns("light")+`, `+doorList.shareColumns("door")+`, `+airconList.shareColumns("aircon")+`,
		   c.sizes_sent_at, c.sizes_reminded_at, c.sizes_remind_count,
		   CASE WHEN acc.token IS NOT NULL AND c.accepted_at IS NULL THEN CAST(`+constructionWorkOf("c")+` AS TEXT) END,
		   (SELECT COUNT(*) FROM defect_reports d WHERE d.case_id = c.id AND d.status = 'open'), (SELECT MAX(d.resolved_at) FROM defect_reports d WHERE d.case_id = c.id)
		 FROM cases c
		 LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) sel ON true
		 LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) acc ON true
		 LEFT JOIN LATERAL (SELECT token, sent_at FROM share_links WHERE kind = ? AND target_id = c.id AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1) hand ON true
		 `+needList.shareJoins("need")+outletList.shareJoins("outlet")+cabinetList.shareJoins("cabinet")+lightList.shareJoins("light")+doorList.shareJoins("door")+airconList.shareJoins("aircon")+`
		 WHERE c.id = ANY(?)`,
		[]any{ShareSelections, ShareAcceptance, ShareHandover, ShareNeeds, ShareOutlets, ShareCabinets, ShareLights, ShareDoors, ShareAircons, ids},
		func(row rowScanner) error {
			var caseID int64
			var selToken, selAt, selReminded, accToken, accAt, accReminded sql.NullString
			var handToken, handAt, handReminded, handSigned sql.NullString
			var proposals, agreements, contracts string
			var needs, outlets, cabinets, lights, doors, aircons listShareScan
			var sizesSent, sizesReminded sql.NullString
			var sizesCount int
			var work, defectsAnswered sql.NullString
			var openDefects int
			var selCount, accCount, handCount, handItems, handPending int
			targets := []any{&caseID, &selToken, &selAt, &selReminded, &selCount, &accToken, &accAt, &accReminded, &accCount,
				&handToken, &handAt, &handReminded, &handCount, &handSigned, &handItems, &handPending, &proposals, &agreements, &contracts}
			if err := row.Scan(slices.Concat(targets, needs.targets(), outlets.targets(), cabinets.targets(), lights.targets(), doors.targets(), aircons.targets(), []any{&sizesSent, &sizesReminded, &sizesCount, &work, &openDefects, &defectsAnswered})...); err != nil {
				return err
			}
			source := sources[caseID]
			source.NeedsShare, source.OutletsShare, source.CabinetsShare = needs.share(), outlets.share(), cabinets.share()
			source.LightsShare = lights.share()
			source.DoorsShare = doors.share()
			source.AirconsShare = aircons.share()
			source.SizesShare = SizesShare{SentAt: parseTime(sizesSent), SelectionsReminder: SelectionsReminder{LastRemindedAt: parseTime(sizesReminded), RemindCount: sizesCount}}
			source.SelectionsShare = SelectionsShare{Token: selToken.String, SharedAt: parseTime(selAt),
				SelectionsReminder: SelectionsReminder{LastRemindedAt: parseTime(selReminded), RemindCount: selCount}}
			source.AcceptanceShare = AcceptanceShare{Token: accToken.String, SharedAt: parseTime(accAt), OpenDefectReports: openDefects, DefectsAnsweredAt: parseTime(defectsAnswered),
				SelectionsReminder: SelectionsReminder{LastRemindedAt: parseTime(accReminded), RemindCount: accCount}}
			if work.Valid {
				scope, err := decodeConstructionScope(work.String)
				if err != nil {
					return err
				}
				source.AcceptanceShare.WorkLeft, source.AcceptanceShare.DoneAt = scope.WorkLeft(s.today()), scope.lastDoneAt
			}
			source.Handover = HandoverShare{Token: handToken.String, SharedAt: parseTime(handAt), Items: handItems, Pending: handPending, SignedAt: parseTime(handSigned),
				SelectionsReminder: SelectionsReminder{LastRemindedAt: parseTime(handReminded), RemindCount: handCount}}
			if err := json.Unmarshal([]byte(proposals), &source.Proposals); err != nil {
				return fmt.Errorf("decode proposals: %w", err)
			}
			if err := json.Unmarshal([]byte(agreements), &source.DesignAgreements); err != nil {
				return fmt.Errorf("decode design agreements: %w", err)
			}
			if err := json.Unmarshal([]byte(contracts), &source.Contracts); err != nil {
				return fmt.Errorf("decode construction contracts: %w", err)
			}
			return nil
		})
}

func (s *Store) CaseClientShares(ctx context.Context, caseID int64) (*ClientTodoSources, error) {
	sources := map[int64]*ClientTodoSources{caseID: {}}
	if err := s.batchCaseShareTokens(ctx, []int64{caseID}, sources); err != nil {
		return nil, err
	}
	return sources[caseID], nil
}

func (s *Store) batchSettlements(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	pending, err := s.PendingSettlements(ctx, ids)
	if err != nil {
		return err
	}
	for caseID, settlement := range pending {
		sources[caseID].Settlement = &settlement
	}
	return nil
}

func (s *Store) batchClientTasks(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	todos, err := s.queryTodos(ctx, `t.case_id = ANY(?) AND t.for_client AND t.done_at IS NULL`, ids)
	for _, todo := range todos {
		sources[todo.CaseID].ClientTasks = append(sources[todo.CaseID].ClientTasks, todo)
	}
	return err
}

func (s *Store) batchDrawingApprovals(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	pending, err := s.PendingDocumentApprovals(ctx, ids)
	for caseID, drawings := range pending {
		sources[caseID].Drawings = drawings
	}
	return err
}

func (s *Store) batchClientItems(ctx context.Context, ids []int64, sources map[int64]*ClientTodoSources) error {
	items, err := s.OpenClientItems(ctx, ids)
	for _, item := range items {
		sources[item.CaseID].ClientItems = append(sources[item.CaseID].ClientItems, item)
	}
	return err
}

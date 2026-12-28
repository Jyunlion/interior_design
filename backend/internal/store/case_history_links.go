package store

import (
	"context"
	"database/sql"
	"slices"
	"strings"
	"time"
)

type historyLink struct {
	id         int64
	kind       ShareKind
	targetID   int64
	createdAt  time.Time
	sentAt     *time.Time
	revokedAt  *time.Time
	withdrawn  bool
	openedAt   *time.Time
	lastOpened *time.Time
	opens      int
}

var (
	madeWhenSent    = []ShareKind{ShareQuote, ShareChangeOrder, ShareMeeting, ShareDesignAgreement, ShareConstructionContract, ShareDrawingApproval, ShareSettlement, ShareProposal}
	keptFromHistory = []string{string(SharePeer), string(ShareCrewPrice), string(ShareCrewAsk), string(SharePunch)}

	caseLinkNames = map[ShareKind]string{
		ShareSelections: "選材清單", ShareNeeds: "需求清單", ShareOutlets: "開關插座表", ShareCabinets: "櫃體表", ShareLights: "燈具表", ShareDoors: "室內門表", ShareAircons: "冷氣配置表", ShareProgress: "進度連結", ShareAcceptance: "驗收連結", ShareHandover: "交屋清單",
	}
	deletedNames = map[ShareKind]string{
		ShareQuote: "報價", ShareChangeOrder: "變更單", ShareMeeting: "會議紀錄", ShareDesignAgreement: "設計委託單", ShareConstructionContract: "工程合約書", ShareDrawingApproval: "圖面", ShareDocument: "圖面",
		ShareSettlement: "結算單", ShareProposal: "設計提案", ShareEstimate: "概算", SharePayment: "請款單", ShareCrew: "師傅的進場連結",
	}
)

func (s *Store) readDocumentNames(ctx context.Context, caseID int64, found *historySources) ([]CaseEvent, error) {
	return nil, eachRow(ctx, s.db, "history document names", `
		SELECT 'quote', id, '第 ' || version || ' 版報價', '', 0 FROM quotes WHERE case_id = ?
		UNION ALL SELECT 'change_order', id, '變更單 #' || number || ' ' || title, '', 0 FROM change_orders WHERE case_id = ?
		UNION ALL SELECT 'meeting', id, '會議紀錄「' || title || '」', '', 0 FROM meeting_notes WHERE case_id = ?
		UNION ALL SELECT 'design_agreement', id, '第 ' || version || ' 版設計委託單', '', 0 FROM design_agreements WHERE case_id = ?
		UNION ALL SELECT 'construction_contract', id, '第 ' || version || ' 版工程合約書', '', 0 FROM construction_contracts WHERE case_id = ?
		UNION ALL SELECT 'settlement', id, '第 ' || version || ' 版結算單', '', 0 FROM settlements WHERE case_id = ?
		UNION ALL SELECT 'estimate', id, '第 ' || version || ' 版概算', '', 0 FROM case_estimates WHERE case_id = ?
		UNION ALL SELECT 'proposal', id, '設計提案「' || title || '」第 ' || version || ' 版', '', 0 FROM design_proposals WHERE case_id = ?
		UNION ALL SELECT 'drawing_approval', id, '圖面「' || title || '」第 ' || version || ' 版', '', group_id FROM case_documents WHERE case_id = ?
		UNION ALL SELECT 'document', group_id, '圖面「' || MAX(title) || '」', '', 0 FROM case_documents WHERE case_id = ? GROUP BY group_id
		UNION ALL SELECT 'payment', m.id, '請款單「' || `+installmentLabel+` || '」', '', 0 FROM payment_milestones m WHERE m.case_id = ?
		UNION ALL SELECT 'crew', id, trade, crew_name, 0 FROM crew_assignments WHERE case_id = ?`, slices.Repeat([]any{caseID}, 12), func(row rowScanner) error {
		var document EventDocument
		var name, crewName string
		var drawing int64
		if err := row.Scan(&document.Kind, &document.ID, &name, &crewName, &drawing); err != nil {
			return err
		}
		if drawing > 0 {
			found.drawings[document.ID] = drawing
		}
		if document.Kind == string(ShareCrew) {
			name = crewOf(name)
			found.crews[document.ID] = crewName
		}
		found.names[document] = name
		return nil
	})
}

func (s *Store) readHistoryLinks(ctx context.Context, caseID int64, found *historySources) ([]CaseEvent, error) {
	return nil, eachRow(ctx, s.db, "history links", `SELECT row_number() OVER (ORDER BY created_at, token), kind, target_id, created_at, sent_at, revoked_at, revoked_reason = ?, first_opened_at, last_opened_at, open_count
		FROM share_links WHERE case_id = ? AND NOT kind = ANY(?) ORDER BY created_at, token`, []any{revokedWithdrawn, caseID, keptFromHistory}, func(row rowScanner) error {
		var link historyLink
		var createdAt string
		var sentAt, revokedAt, openedAt, lastOpened sql.NullString
		err := row.Scan(&link.id, &link.kind, &link.targetID, &createdAt, &sentAt, &revokedAt, &link.withdrawn, &openedAt, &lastOpened, &link.opens)
		link.createdAt, link.sentAt, link.revokedAt = mustParseTime(createdAt), parseTime(sentAt), parseTime(revokedAt)
		link.openedAt, link.lastOpened = parseTime(openedAt), parseTime(lastOpened)
		found.links = append(found.links, link)
		return err
	})
}

func (found *historySources) subjectOf(link historyLink) (string, *EventDocument) {
	if name, ok := caseLinkNames[link.kind]; ok {
		return name, &EventDocument{Kind: string(link.kind)}
	}
	document := EventDocument{string(link.kind), link.targetID}
	name, exists := found.names[document]
	if !exists {
		return deletedNames[link.kind] + "（已刪除，內容查不到）", nil
	}
	if link.kind == ShareCrew {
		return name + "的進場連結", &document
	}
	switch link.kind {
	case ShareDrawingApproval:
		return name, &EventDocument{string(SignDrawing), found.drawings[link.targetID]}
	case ShareDocument:
		return name, &EventDocument{string(SignDrawing), link.targetID}
	default:
		return name, &document
	}
}

func (found *historySources) linkEvents() []CaseEvent {
	events := []CaseEvent{}
	resent := map[EventDocument]int{}
	for _, link := range found.links {
		resent[EventDocument{string(link.kind), link.targetID}]++
	}
	for _, link := range found.links {
		subject, document := found.subjectOf(link)
		replaced := link.revokedAt != nil && slices.Contains(madeWhenSent, link.kind) && resent[EventDocument{string(link.kind), link.targetID}] > 1
		add := func(kind EventKind, at *time.Time, who, what string) *CaseEvent {
			events = append(events, CaseEvent{Key: eventKey(string(kind), link.id), Kind: kind, At: *at, Who: who, What: what + subject, Subject: subject, Document: document})
			return &events[len(events)-1]
		}
		if sent := found.sentEvent(link, add); sent != nil && replaced {
			sent.Unknown = "這次送出後收回來改過，當時的內容沒有留下，只查得到最後的版本。"
		}
		if link.openedAt != nil {
			who, crewName := byOpener, ""
			if link.kind == ShareCrew {
				if who = strings.TrimSuffix(subject, "的進場連結"); document == nil {
					who = "師傅"
				}
				crewName = found.crews[link.targetID]
			}
			opened := add(EventOpened, link.openedAt, who, "第一次打開")
			opened.CrewName, opened.Times, opened.LastAt = crewName, link.opens, link.lastOpened
		}
		if link.revokedAt == nil {
			continue
		}
		if link.kind == SharePayment && link.withdrawn {
			add(EventBillWithdrawn, link.revokedAt, byDesigner, "收回")
			continue
		}
		closed := "停用連結："
		if replaced {
			closed = "收回"
		}
		add(EventLinkClosed, link.revokedAt, byDesigner, closed)
	}
	return events
}

func (found *historySources) sentEvent(link historyLink, add func(EventKind, *time.Time, string, string) *CaseEvent) *CaseEvent {
	if link.kind == SharePayment {
		if !link.withdrawn {
			return nil
		}
		billed := add(EventBilled, &link.createdAt, byDesigner, "送出")
		billed.Unknown = "這次請款後來收回，當時的金額沒有留下。"
		return nil
	}
	pressed := link.sentAt != nil && (link.openedAt == nil || !link.sentAt.Equal(*link.openedAt))
	if !slices.Contains(madeWhenSent, link.kind) {
		if !pressed {
			return nil
		}
		return add(EventSent, link.sentAt, byDesigner, "最近一次傳出")
	}
	if link.kind == ShareProposal && link.sentAt == nil {
		return nil
	}
	sent := add(EventSent, &link.createdAt, byDesigner, "送出")
	switch {
	case !pressed && link.openedAt == nil:
		sent.Unknown = "沒有記到傳到 LINE、複製連結或被打開。"
	case pressed && link.sentAt.Sub(link.createdAt) >= time.Minute:
		sent.LastAt = link.sentAt
	}
	return sent
}

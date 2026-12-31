package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/domain"
)

func (s *Store) readHistoryItems(ctx context.Context, caseID int64, found *historySources) ([]CaseEvent, error) {
	return nil, eachRow(ctx, s.db, "agreed items", `SELECT li.owner_kind, li.owner_id, li.space, li.name, li.brand_model, li.unit, li.quantity_milli, li.unit_price
		FROM line_items li WHERE (li.owner_kind = ? AND li.owner_id IN (SELECT id FROM quotes WHERE case_id = ? AND confirmed_at IS NOT NULL))
		   OR (li.owner_kind = ? AND li.owner_id IN (SELECT id FROM change_orders WHERE case_id = ? AND decided_at IS NOT NULL))
		ORDER BY li.owner_kind, li.owner_id, li.position`, []any{ownerQuote, caseID, ownerChangeOrder, caseID}, func(row rowScanner) error {
		var document EventDocument
		var space, brand string
		var item domain.LineItem
		if err := row.Scan(&document.Kind, &document.ID, &space, &item.Name, &brand, &item.Unit, &item.QuantityMilli, &item.UnitPrice); err != nil {
			return err
		}
		amount := item.Amount()
		quantity := strconv.FormatFloat(float64(item.QuantityMilli)/1000, 'f', -1, 64)
		text := placed(placed(space, item.Name), brand) + "，" + quantity + " " + item.Unit
		found.contents[document] = append(found.contents[document], EventLine{Text: text, Amount: &amount})
		return nil
	})
}

func (s *Store) readPriceDecisions(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "price decisions", `
		SELECT 'quote', id, version, '第 ' || version || ' 版報價', TRUE, confirmed_by, confirmed_at, total,
		       concat_ws('，', CASE WHEN tax_rate > 0 THEN '含營業稅 ' || tax_rate || '%' END, CASE WHEN discount > 0 THEN '已扣折讓 NT$ ' || to_char(discount, 'FM999,999,999,990') END,
		         CASE WHEN design_credit > 0 THEN '已折抵設計費 NT$ ' || to_char(design_credit, 'FM999,999,999,990') END)
		FROM quotes WHERE case_id = ? AND confirmed_at IS NOT NULL
		UNION ALL
		SELECT 'change_order', id, 0, '變更單 #' || number || ' ' || title, status = ?, decided_by, decided_at, total,
		       concat_ws('，', CASE WHEN reject_reason <> '' THEN '原因：' || reject_reason END, CASE WHEN extra_days > 0 THEN '工期加 ' || extra_days || ' 天' END,
		         CASE WHEN tax_rate > 0 THEN '含營業稅 ' || tax_rate || '%' END, CASE WHEN reason <> '' THEN '變更說明：' || reason END)
		FROM change_orders WHERE case_id = ? AND decided_at IS NOT NULL`, []any{caseID, ChangeOrderApproved, caseID}, func(row rowScanner) error {
		var event CaseEvent
		var document EventDocument
		var agreed bool
		var at string
		var total int64
		if err := row.Scan(&document.Kind, &document.ID, &event.version, &event.Subject, &agreed, &event.Who, &at, &total, &event.Detail); err != nil {
			return err
		}
		event.Key, event.At, event.Amount, event.Document = eventKey(document.Kind, document.ID), mustParseTime(at), &total, &document
		event.Kind, event.What = EventRefused, "不同意"+event.Subject
		if agreed {
			event.Kind, event.Signature = EventConfirmed, &EventSignature{Kind: SignatureKind(document.Kind), ID: document.ID}
		}
		if event.version > 0 {
			event.series = document.Kind
		}
		events = append(events, event)
		return nil
	})
	return events, err
}

func (s *Store) readDocumentDecisions(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "document decisions", `
		SELECT 'confirmed', 'design_agreement', 'design_agreement', id, id, 'design_agreement', version, '第 ' || version || ' 版設計委託單', confirmed_by, confirmed_at, total, '', ''
		FROM design_agreements WHERE case_id = ? AND confirmed_at IS NOT NULL
		UNION ALL
		SELECT 'confirmed', 'construction_contract', 'construction_contract', id, id, 'construction_contract', version, '第 ' || version || ' 版工程合約書', confirmed_by, confirmed_at, total,
		       CASE WHEN quote_version > 0 THEN '依第 ' || quote_version || ' 版報價' ELSE '' END, ''
		FROM construction_contracts WHERE case_id = ? AND confirmed_at IS NOT NULL
		UNION ALL
		SELECT 'confirmed', 'settlement', 'settlement', id, id, 'settlement', version, '第 ' || version || ' 版結算單', confirmed_by, confirmed_at,
		       CAST(CAST(snapshot AS JSONB) ->> 'contractTotal' AS BIGINT), '金額是合約總額', ''
		FROM settlements WHERE case_id = ? AND confirmed_at IS NOT NULL
		UNION ALL
		SELECT 'confirmed', 'drawing', 'drawing', d.group_id, d.id, 'drawing-' || d.group_id, d.version, '圖面「' || d.title || '」第 ' || d.version || ' 版', p.confirmed_by, p.confirmed_at, NULL, '', ''
		FROM document_approvals p JOIN case_documents d ON d.id = p.document_id WHERE d.case_id = ? AND p.confirmed_at IS NOT NULL
		UNION ALL
		SELECT 'confirmed', 'meeting', '', id, id, '', 0, '會議紀錄「' || title || '」', confirmed_by, confirmed_at, NULL, '開會日 ' || replace(held_on, '-', '/'), body
		FROM meeting_notes WHERE case_id = ? AND confirmed_at IS NOT NULL
		UNION ALL
		SELECT 'confirmed', 'proposal', '', id, id, 'proposal-' || group_id, version, '設計提案「' || title || '」第 ' || version || ' 版', confirmed_by, confirmed_at, NULL,
		       concat_ws('，', (SELECT '選' || string_agg(o.name, '、' ORDER BY o.position) FROM design_proposal_options o WHERE o.proposal_id = p.id AND o.chosen), CASE WHEN client_comment <> '' THEN '業主寫：' || client_comment END), ''
		FROM design_proposals p WHERE case_id = ? AND confirmed_at IS NOT NULL
		UNION ALL
		SELECT 'in_person', 'proposal', '', id, id, '', version, '設計提案「' || title || '」第 ' || version || ' 版', '', in_person_at, NULL,
		       COALESCE((SELECT '選' || string_agg(o.name, '、' ORDER BY o.position) FROM design_proposal_options o WHERE o.proposal_id = p.id AND o.chosen), ''), ''
		FROM design_proposals p WHERE case_id = ? AND in_person_at IS NOT NULL
		UNION ALL
		SELECT 'refused', 'proposal', '', id, id, '', version, '設計提案「' || title || '」第 ' || version || ' 版', asked_by, asked_at, NULL, client_comment, ''
		FROM design_proposals WHERE case_id = ? AND asked_at IS NOT NULL
		UNION ALL
		SELECT 'sent', 'weekly', '', id, id, '', 0, '新家週報 ' || replace(from_on, '-', '/') || ' 起', '', sent_at, NULL, '', '' FROM weekly_reports WHERE case_id = ? AND sent_at IS NOT NULL
		UNION ALL
		SELECT 'opened', 'weekly', '', id, id, '', 0, '新家週報 ' || replace(from_on, '-', '/') || ' 起', '', opened_at, NULL, '', '' FROM weekly_reports WHERE case_id = ? AND opened_at IS NOT NULL`,
		slices.Repeat([]any{caseID}, 10), func(row rowScanner) error {
			var event CaseEvent
			var document EventDocument
			var signature EventSignature
			var at, body string
			var total sql.NullInt64
			if err := row.Scan(&event.Kind, &document.Kind, &signature.Kind, &document.ID, &signature.ID, &event.series, &event.version, &event.Subject, &event.Who, &at, &total, &event.Detail, &body); err != nil {
				return err
			}
			event.Key, event.At, event.Amount, event.Document = fmt.Sprintf("%s-%s-%d", event.Kind, document.Kind, signature.ID), mustParseTime(at), eventAmount(total), &document
			if event.Lines = textLines(body); len(event.Lines) == 0 {
				event.Lines = nil
			}
			if signature.Kind != "" {
				event.Signature = &signature
			}
			switch event.Kind {
			case EventInPerson:
				event.Who, event.What, event.Unknown = byDesigner, "記下業主當面選定"+event.Subject, inPersonOnly
			case EventRefused:
				event.What = "都不要，想再調整" + event.Subject
			case EventSent:
				event.Who, event.What = byDesigner, "送出"+event.Subject
			case EventOpened:
				event.Who, event.What, event.Times = byOpener, "第一次打開"+event.Subject, 1
			}
			events = append(events, event)
			return nil
		})
	return events, err
}

const inPersonOnly = "這是設計師記的，業主沒有在連結上確認。"

type listedThing struct {
	Space      string `json:"space"`
	Text       string `json:"text"`
	Name       string `json:"name"`
	Kind       string `json:"kind"`
	Purpose    string `json:"purpose"`
	Place      string `json:"place"`
	Opening    string `json:"opening"`
	Swing      string `json:"swing"`
	CoolingW   *int   `json:"coolingW"`
	Outdoor    string `json:"outdoor"`
	Drain      string `json:"drain"`
	Power      string `json:"power"`
	Quantity   int    `json:"quantity"`
	WidthCm    *int   `json:"widthCm"`
	LengthCm   *int   `json:"lengthCm"`
	Watts      *int   `json:"watts"`
	Kelvin     *int   `json:"kelvin"`
	HeightCm   *int   `json:"heightCm"`
	Note       string `json:"note"`
	ClientNote string `json:"clientNote"`
}

func (thing listedThing) line(list string) EventLine {
	text := placed(thing.Space, thing.Text)
	switch list {
	case string(ShareOutlets):
		text = fmt.Sprintf("%s ×%d", placed(placed(thing.Space, thing.Kind), thing.Purpose), thing.Quantity)
		if thing.HeightCm != nil {
			text += fmt.Sprintf("，高 %d 公分", *thing.HeightCm)
		}
	case string(ShareLights):
		text = thing.lightText()
	case string(ShareDoors):
		text = thing.doorText()
	case string(ShareAircons):
		text = thing.airconText()
	case string(ShareCabinets):
		text = placed(thing.Space, thing.Name)
		if thing.WidthCm != nil {
			text += fmt.Sprintf("，寬 %d 公分", *thing.WidthCm)
		}
	}
	if note := cmp.Or(thing.ClientNote, thing.Note); note != "" {
		text += "，備註：" + note
	}
	return EventLine{Text: text}
}

func (thing listedThing) lightText() string {
	amount := fmt.Sprintf(" ×%d", thing.Quantity)
	if thing.LengthCm != nil {
		amount = fmt.Sprintf(" %d 公分", *thing.LengthCm)
	}
	text := placed(placed(thing.Space, thing.Kind), thing.Purpose) + amount
	if thing.Watts != nil {
		text += fmt.Sprintf("，%dW", *thing.Watts)
	}
	if thing.Kelvin != nil {
		text += fmt.Sprintf("，%dK", *thing.Kelvin)
	}
	return text
}

func (thing listedThing) doorText() string {
	text := fmt.Sprintf("%s ×%d", placed(placed(thing.Space, thing.Kind), thing.Place), thing.Quantity)
	if thing.WidthCm != nil && thing.HeightCm != nil {
		text += fmt.Sprintf("，門洞 %d × %d 公分", *thing.WidthCm, *thing.HeightCm)
	}
	for _, detail := range []string{thing.Opening, thing.Swing} {
		if detail != "" {
			text += "，" + detail
		}
	}
	return text
}

func (thing listedThing) airconText() string {
	text := fmt.Sprintf("%s ×%d", placed(placed(thing.Space, thing.Kind), thing.Place), thing.Quantity)
	for _, detail := range []string{coolingText(thing.CoolingW), labelled("室外機 ", thing.Outdoor), thing.Drain, thing.Power} {
		if detail != "" {
			text += "，" + detail
		}
	}
	return text
}

func (s *Store) readListConfirmations(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "list confirmations", `
		SELECT 'needs', id, version, confirmed_by, confirmed_at, lines FROM client_need_confirmations WHERE case_id = ?
		UNION ALL SELECT 'outlets', id, version, confirmed_by, confirmed_at, lines FROM case_outlet_confirmations WHERE case_id = ?
		UNION ALL SELECT 'cabinets', id, version, confirmed_by, confirmed_at, lines FROM case_cabinet_confirmations WHERE case_id = ?
		UNION ALL SELECT 'lights', id, version, confirmed_by, confirmed_at, lines FROM case_light_confirmations WHERE case_id = ?
		UNION ALL SELECT 'doors', id, version, confirmed_by, confirmed_at, lines FROM case_door_confirmations WHERE case_id = ?
		UNION ALL SELECT 'aircons', id, version, confirmed_by, confirmed_at, lines FROM case_aircon_confirmations WHERE case_id = ?`, []any{caseID, caseID, caseID, caseID, caseID, caseID}, func(row rowScanner) error {
		var event CaseEvent
		var id int64
		var list, at, lines string
		if err := row.Scan(&list, &id, &event.version, &event.Who, &at, &lines); err != nil {
			return err
		}
		things := []listedThing{}
		if err := json.Unmarshal([]byte(lines), &things); err != nil {
			return fmt.Errorf("decode confirmed list: %w", err)
		}
		event.Key, event.Kind, event.At, event.series = eventKey(list, id), EventConfirmed, mustParseTime(at), list
		event.Subject, event.Detail = fmt.Sprintf("第 %d 版%s", event.version, caseLinkNames[ShareKind(list)]), fmt.Sprintf("共 %d 項", len(things))
		event.Document = &EventDocument{list, caseID}
		for _, thing := range things {
			event.Lines = append(event.Lines, thing.line(list))
		}
		events = append(events, event)
		return nil
	})
	return events, err
}

const placesNamed = 4

type answeredChoice struct {
	ID         int64  `json:"id"`
	Place      string `json:"place"`
	Spec       string `json:"spec"`
	PriceDelta int64  `json:"priceDelta"`
	Comment    string `json:"comment"`
}

func (choice answeredChoice) line(kind EventKind) EventLine {
	line := EventLine{Text: choice.Place}
	if choice.Spec != "" && kind != EventRefused {
		line.Text += "：" + choice.Spec
	}
	if choice.Comment != "" {
		line.Text += "（業主寫：" + choice.Comment + "）"
	}
	if choice.PriceDelta != 0 && kind != EventRefused {
		line.Amount = &choice.PriceDelta
	}
	return line
}

func (s *Store) readSelectionAnswers(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	const choice = `json_agg(json_build_object('id', id, 'place', btrim(location || ' ' || item), 'spec', spec, 'priceDelta', price_delta, 'comment', client_comment) ORDER BY id)`
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "selection answers", `
		SELECT CASE WHEN in_person_at IS NULL THEN 'confirmed' ELSE 'in_person' END, '確認選材', confirmed_by, confirmed_at, `+choice+`
		FROM material_selections WHERE case_id = ? AND confirmed_at IS NOT NULL GROUP BY 1, confirmed_by, confirmed_at
		UNION ALL
		SELECT 'refused', CASE WHEN status = ? THEN '不換，維持原本的' ELSE '不喜歡，請再找' END, rejected_by, rejected_at, `+choice+`
		FROM material_selections WHERE case_id = ? AND rejected_at IS NOT NULL GROUP BY 2, rejected_by, rejected_at
		UNION ALL
		SELECT 'answer_taken_back', answer, answered_by, answered_at, json_build_array(json_build_object('id', selection_id, 'place', btrim(location || ' ' || item), 'spec', spec, 'priceDelta', price_delta, 'comment', client_comment))
		FROM selection_take_backs WHERE case_id = ?
		UNION ALL
		SELECT 'taken_back', '', taken_back_by, taken_back_at, json_build_array(json_build_object('id', selection_id, 'place', btrim(location || ' ' || item), 'spec', spec, 'priceDelta', price_delta, 'comment', ''))
		FROM selection_take_backs WHERE case_id = ?`, []any{caseID, SelectionDeclined, caseID, caseID, caseID}, func(row rowScanner) error {
		var event CaseEvent
		var answer, at, listed string
		if err := row.Scan(&event.Kind, &answer, &event.Who, &at, &listed); err != nil {
			return err
		}
		choices := []answeredChoice{}
		if err := json.Unmarshal([]byte(listed), &choices); err != nil {
			return fmt.Errorf("decode answered selections: %w", err)
		}
		event.Key, event.At = fmt.Sprintf("selection-%s-%s-%d", event.Kind, answer, choices[0].ID), mustParseTime(at)
		event.Document = &EventDocument{string(ShareSelections), choices[0].ID}
		event.describeSelections(SelectionStatus(answer), answer, choices)
		for _, choice := range choices {
			event.Lines = append(event.Lines, choice.line(event.Kind))
		}
		events = append(events, event)
		return nil
	})
	return events, err
}

func (event *CaseEvent) describeSelections(status SelectionStatus, answer string, choices []answeredChoice) {
	places := []string{}
	for _, choice := range choices {
		if !slices.Contains(places, choice.Place) {
			places = append(places, choice.Place)
		}
	}
	event.Subject = fmt.Sprintf("選材 %d 項", len(places))
	if len(places) == 1 {
		event.Subject = "選材「" + places[0] + "」"
	} else {
		event.Detail = strings.Join(places[:min(len(places), placesNamed)], "、")
		if len(places) > placesNamed {
			event.Detail += "等"
		}
	}
	if event.Kind == "answer_taken_back" {
		event.Later = "後來業主自己收回了"
		switch {
		case status == SelectionConfirmed && strings.TrimSpace(event.Who) == "":
			event.Kind = EventInPerson
		case status == SelectionConfirmed:
			event.Kind = EventConfirmed
		case status == SelectionDeclined:
			event.Kind, answer = EventRefused, "不換，維持原本的"
		default:
			event.Kind, answer = EventRefused, "不喜歡，請再找"
		}
	}
	switch event.Kind {
	case EventInPerson:
		event.Who, event.What, event.Unknown = byDesigner, "記下業主當面選定"+event.Subject, inPersonOnly
	case EventRefused:
		event.What = answer + "：" + event.Subject
	case EventTakenBack:
		event.What = "收回自己的回覆：" + event.Subject
	}
}

func (s *Store) readClientWords(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "client words", `
		SELECT 'asked', list, case_id, id, '請設計師修改' || `+listNameOf("list")+`, asked_by, asked_at, message, '' FROM client_list_asks WHERE case_id = ?
		UNION ALL
		SELECT 'asked', 'client_request', id, id, CASE source_kind WHEN 'quote' THEN '問了報價單的問題' WHEN 'design_agreement' THEN '問了設計委託單的問題' WHEN 'construction_contract' THEN '問了工程合約書的問題' WHEN 'settlement' THEN '問了結算單的問題' WHEN 'selections' THEN '問了選材：' || location WHEN 'drawing_approval' THEN '問了圖面：' || location WHEN 'meeting' THEN '問了會議紀錄：' || location ELSE COALESCE('問了' || `+listNameOf("source_kind")+` || '的問題', '提問或調整' || CASE WHEN location = '' THEN '' ELSE '：' || location END) END,
		       requester, created_at, description, '' FROM client_requests WHERE case_id = ?
		UNION ALL
		SELECT 'asked', 'punch', id, id, '說有地方要修' || CASE WHEN location = '' THEN '' ELSE '：' || location END, reporter, created_at, description, '' FROM defect_reports WHERE case_id = ?
		UNION ALL
		SELECT 'asked', 'punch', id, id, '報修' || CASE WHEN location = '' THEN '' ELSE '：' || location END, reporter, created_at, description, '' FROM repair_requests WHERE case_id = ?
		UNION ALL
		SELECT 'client_did', 'todo', id, id, '回報做好了：' || title, client_done_by, done_at, client_reply, '' FROM case_todos WHERE case_id = ? AND done_at IS NOT NULL AND client_done_by <> ''
		UNION ALL
		SELECT 'client_did', 'client_item', id, id, '填了「' || name || '」的尺寸', '業主', size_at,
		       concat_ws('，', NULLIF(brand_model, ''), '寬 ' || width_mm / 10.0::float8 || ' 公分', '深 ' || depth_mm / 10.0::float8 || ' 公分', '高 ' || height_mm / 10.0::float8 || ' 公分'), ''
		FROM client_supplied_items WHERE case_id = ? AND size_at IS NOT NULL AND size_by = ?
		UNION ALL
		SELECT 'confirmed', 'acceptance', case_id, id, '完工驗收', accepted_by, accepted_at, '', signature FROM cancelled_acceptances WHERE case_id = ?
		UNION ALL
		SELECT 'cancelled', 'acceptance', case_id, id, '取消完工驗收', '設計師', cancelled_at, reason, '' FROM cancelled_acceptances WHERE case_id = ?`,
		[]any{caseID, caseID, caseID, caseID, caseID, caseID, ClientItemByClient, caseID, caseID}, func(row rowScanner) error {
			var event CaseEvent
			var document EventDocument
			var id int64
			var at, signature string
			if err := row.Scan(&event.Kind, &document.Kind, &document.ID, &id, &event.What, &event.Who, &at, &event.Detail, &signature); err != nil {
				return err
			}
			event.Key, event.At, event.Document, event.Subject = fmt.Sprintf("%s-%s-%s-%d", event.Kind, document.Kind, event.What, id), mustParseTime(at), &document, event.What
			if document.Kind == string(ShareAcceptance) {
				if event.Kind == EventCancelled {
					event.PrivateNote, event.Detail = event.Detail, ""
				} else {
					event.Later = "後來設計師取消了這次驗收"
				}
				if signature != "" {
					event.Signature = &EventSignature{Image: signature}
				}
			}
			events = append(events, event)
			return nil
		})
	return events, err
}

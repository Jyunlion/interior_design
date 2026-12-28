package store

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

var paymentMethodNames = map[PaymentMethod]string{PaymentMethodTransfer: "匯款", PaymentMethodCash: "現金", PaymentMethodCheck: "支票", PaymentMethodOther: "其他方式"}

func slashed(isoDate string) string {
	return strings.ReplaceAll(isoDate[:min(len(isoDate), len("2006-01-02"))], "-", "/")
}

func (s *Store) readMoneyEvents(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "money events", `
		SELECT 'billed', m.id, m.id, `+installmentLabel+`, '', m.requested_at, m.amount, m.due_on, m.first_due_on, '', '', ''
		FROM payment_milestones m WHERE m.case_id = ? AND m.requested_at IS NOT NULL
		  AND NOT EXISTS (SELECT 1 FROM milestone_payments p WHERE p.milestone_id = m.id AND p.recorded_at = m.requested_at)
		  AND NOT EXISTS (SELECT 1 FROM deleted_milestone_payments d WHERE d.milestone_id = m.id AND d.recorded_at = m.requested_at)
		UNION ALL
		SELECT 'paid', p.id, m.id, `+installmentLabel+`, '', p.recorded_at, p.amount, p.paid_at, '', p.method, p.account_last5, ''
		FROM milestone_payments p JOIN payment_milestones m ON m.id = p.milestone_id WHERE m.case_id = ?
		UNION ALL
		SELECT 'paid', -d.payment_id, m.id, `+installmentLabel+`, '', d.recorded_at, d.amount, d.paid_at, '', d.method, d.account_last5, 'deleted'
		FROM deleted_milestone_payments d JOIN payment_milestones m ON m.id = d.milestone_id WHERE m.case_id = ?
		UNION ALL
		SELECT 'paid_deleted', d.id, m.id, `+installmentLabel+`, '', d.deleted_at, d.amount, d.paid_at, '', '', '', d.reason
		FROM deleted_milestone_payments d JOIN payment_milestones m ON m.id = d.milestone_id WHERE m.case_id = ?
		UNION ALL
		SELECT 'transfer', MIN(r.id), MIN(m.id), string_agg(`+installmentLabel+`, '、' ORDER BY r.id), r.reported_by, r.reported_at, SUM(r.amount), r.transferred_on, r.note, 'transfer', r.account_last5,
		       CASE WHEN bool_and(r.resolution = 'dismissed') THEN 'dismissed' ELSE '' END
		FROM payment_transfer_reports r JOIN payment_milestones m ON m.id = r.milestone_id WHERE m.case_id = ?
		GROUP BY COALESCE(r.batch_id, -r.id), r.reported_by, r.reported_at, r.transferred_on, r.note, r.account_last5
		UNION ALL
		SELECT 'refunded', id, 0, '退還溢收', '', created_at, amount, refunded_on, '', method, account_last5, '' FROM client_refunds WHERE case_id = ?
		UNION ALL
		SELECT 'refunded', -refund_id, 0, '退還溢收', '', recorded_at, amount, refunded_on, '', method, account_last5, 'deleted' FROM deleted_client_refunds WHERE case_id = ?
		UNION ALL
		SELECT 'paid_deleted', -id, 0, '退還溢收', '', deleted_at, amount, refunded_on, '', '', '', reason FROM deleted_client_refunds WHERE case_id = ?`, slices.Repeat([]any{caseID}, 8), func(row rowScanner) error {
		var event CaseEvent
		var id, milestoneID, amount int64
		var recordedAt, on, extra, last5, state string
		var method PaymentMethod
		if err := row.Scan(&event.Kind, &id, &milestoneID, &event.Subject, &event.Who, &recordedAt, &amount, &on, &extra, &method, &last5, &state); err != nil {
			return err
		}
		event.Key, event.At, event.Amount = eventKey(string(event.Kind), id), mustParseTime(recordedAt), &amount
		event.Document = &EventDocument{string(SharePayment), milestoneID}
		if milestoneID == 0 {
			event.Document = &EventDocument{string(ShareSettlement), 0}
		}
		event.Who = cmp.Or(event.Who, byDesigner)
		tail := ""
		if last5 != "" {
			tail = "，末五碼 " + last5
		}
		switch event.Kind {
		case EventBilled:
			event.What = "請款：" + event.Subject
			if on != "" {
				event.Detail = "付款期限 " + slashed(on)
			}
			if extra != "" {
				event.Unknown = "原本的期限是 " + slashed(extra) + "，哪一天改的沒有留下。"
			}
		case EventTransfer:
			event.What = "回報已匯款：" + event.Subject
			event.Detail = "匯款日 " + slashed(on) + tail
			if extra != "" {
				event.Detail += "，業主寫：" + extra
			}
			if state == transferReportDismissed {
				event.Later = "設計師後來標成沒收到"
			}
		case EventPaidDeleted:
			event.What, event.PrivateNote = "刪掉一筆紀錄："+event.Subject, state
			event.Detail = "原本記的日期 " + slashed(on)
		default:
			event.What, event.Detail = "記下收到："+event.Subject, "收款日 "
			if event.Kind == EventRefunded {
				event.What, event.Detail = "記下"+event.Subject, "退款日 "
			}
			event.Detail += slashed(on)
			if name := paymentMethodNames[method]; name != "" {
				event.Detail += "，" + name
			}
			event.Detail += tail
			if state == "deleted" {
				event.Later = "這筆紀錄後來刪掉了"
			}
		}
		events = append(events, event)
		return nil
	})
	return events, err
}

func (s *Store) readDateEvents(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "date events", `
		SELECT 'finish', id, '', '', changed_at, from_on, '', to_on, '', reason FROM case_finish_changes WHERE case_id = ?
		UNION ALL
		SELECT 'appointment', id, title, reply_by, reply_at, starts_on, starts_at, CASE WHEN reply_status = ? THEN '' ELSE reply_starts_on END, reply_starts_at, reply_message
		FROM case_appointments WHERE case_id = ? AND reply_at IS NOT NULL AND reply_status <> ''`, []any{caseID, AppointmentReplyOK, caseID}, func(row rowScanner) error {
		var event CaseEvent
		var id int64
		var source, title, recordedAt, from, fromTime, to, toTime string
		if err := row.Scan(&source, &id, &title, &event.Who, &recordedAt, &from, &fromTime, &to, &toTime, &event.Detail); err != nil {
			return err
		}
		event.Key, event.At, event.Document = eventKey(source, id), mustParseTime(recordedAt), &EventDocument{source, id}
		before, after := strings.TrimSpace(slashed(from)+" "+fromTime), strings.TrimSpace(slashed(to)+" "+toTime)
		switch {
		case source == "finish":
			event.Kind, event.Who, event.What = EventDateChanged, byDesigner, "預計完工從 "+before+" 改到 "+after
		case to == "":
			event.Kind, event.What = EventDateConfirmed, "說可以："+title+"，"+before
		default:
			event.Kind, event.What = EventDateAsked, "想改時間："+title+"，"+before+" 改到 "+after
		}
		event.Subject = event.What
		events = append(events, event)
		return nil
	})
	return events, err
}

func (s *Store) readCrewDateEvents(ctx context.Context, caseID int64, _ *historySources) ([]CaseEvent, error) {
	const visit = ` FROM crew_assignments a WHERE a.case_id = ? AND `
	now, known, wanted := `CAST(`+crewEntryDayOf("a")+` AS TEXT), a.ends_on`, `CAST(`+crewEntryDayBetween("a", "known_starts_on", "known_ends_on")+` AS TEXT), a.known_ends_on`, `CAST(`+crewEntryDayBetween("a", "reschedule_starts_on", "reschedule_ends_on")+` AS TEXT), a.reschedule_ends_on`
	askedReason := `CASE WHEN a.reschedule_requested_at IS NULL AND a.reschedule_by <> '' AND a.reschedule_ends_on = a.ends_on AND a.reschedule_starts_on <= a.starts_on THEN a.reschedule_reason ELSE '' END`
	never := `CAST(NULL AS TEXT), ''`
	events := []CaseEvent{}
	err := eachRow(ctx, s.db, "crew date events", `
		SELECT 'date_confirmed', a.id, a.id, a.trade, a.crew_name, a.confirmed_by, a.confirmed_at, `+now+`, `+never+`, '', FALSE`+visit+`a.confirmed_at IS NOT NULL AND a.confirmed_by <> ''
		UNION ALL
		SELECT 'date_changed', a.id, a.id, a.trade, a.crew_name, '', a.dates_changed_at, `+known+`, `+now+`, `+askedReason+`, a.known_confirmed`+visit+`a.dates_changed_at IS NOT NULL AND a.known_starts_on <> '' AND a.called_off_at IS NULL
		UNION ALL
		SELECT 'date_asked', a.id, a.id, a.trade, a.crew_name, a.reschedule_by, a.reschedule_requested_at, `+now+`, `+wanted+`, a.reschedule_reason, FALSE`+visit+`a.reschedule_requested_at IS NOT NULL AND a.reschedule_starts_on <> ''
		UNION ALL
		SELECT 'crew_done', a.id, a.id, a.trade, a.crew_name, a.done_by, a.done_at, `+never+`, `+never+`, a.done_note, FALSE`+visit+`a.done_at IS NOT NULL
		UNION ALL
		SELECT 'called_off', a.id, a.id, a.trade, a.crew_name, '', a.called_off_at, `+never+`, `+never+`, '', FALSE`+visit+`a.called_off_at IS NOT NULL
		UNION ALL
		SELECT CASE WHEN told.by_phone THEN 'date_phoned' ELSE 'date_told' END, told.told_id, told.id, told.trade, told.crew_name, '', told.sent_at, CAST(`+crewEntryDayOf("told")+` AS TEXT), told.ends_on, `+never+`, '', FALSE
		FROM (SELECT row_number() OVER (ORDER BY d.sent_at, d.crew_assignment_id) AS told_id, a.id, a.case_id, a.trade, a.crew_name, a.sunday_work, d.sent_at, d.starts_on, d.ends_on, d.by_phone
		      FROM crew_date_sends d JOIN crew_assignments a ON a.id = d.crew_assignment_id WHERE a.case_id = ?) told
		UNION ALL
		SELECT 'visit_answered', q.id, a.id, a.trade, q.crew_name, q.crew_name, q.answered_at, CAST(NULL AS TEXT), q.answer, CAST(NULL AS TEXT), CASE WHEN q.answer_starts_on = '' THEN q.starts_on ELSE q.answer_starts_on END, q.answer_note, FALSE
		FROM crew_visit_asks q JOIN crew_assignments a ON a.id = q.crew_assignment_id WHERE q.case_id = ? AND q.answered_at IS NOT NULL
		UNION ALL
		SELECT 'crew_left', v.id, a.id, a.trade, a.crew_name, v.checked_by, v.checked_at, `+never+`, `+never+`, v.lines, v.was_last
		FROM site_leave_checks v JOIN crew_assignments a ON a.id = v.crew_assignment_id
		WHERE v.case_id = ? AND NOT EXISTS (SELECT 1 FROM crew_labor_days d WHERE d.crew_assignment_id = a.id AND d.work_on = v.work_on)`, slices.Repeat([]any{caseID}, 8), func(row rowScanner) error {
		var event CaseEvent
		var id, visitID int64
		var source, trade, by, recordedAt, note string
		var from, to CrewDates
		var marked bool
		if err := row.Scan(&source, &id, &visitID, &trade, &event.CrewName, &by, &recordedAt, scanEntryDay(&from.StartsOn), &from.EndsOn, scanEntryDay(&to.StartsOn), &to.EndsOn, &note, &marked); err != nil {
			return err
		}
		event.Key, event.Kind, event.At = eventKey(source, id), EventKind(source), mustParseTime(recordedAt)
		event.Who, event.PrivateNote, event.Document = crewOf(trade), note, &EventDocument{string(ShareCrew), visitID}
		if by = strings.TrimSpace(by); by != "" {
			event.CrewName = by
		}
		event.describeCrewDates(source, crewOf(trade), from, to, marked)
		if source == "crew_left" {
			var lines []string
			if err := json.Unmarshal([]byte(note), &lines); err != nil {
				return fmt.Errorf("decode leave checks: %w", err)
			}
			event.PrivateNote, event.Detail = "", "看了："+strings.Join(lines, "；")
		}
		event.Subject = event.What
		events = append(events, event)
		return nil
	})
	return events, err
}

func (event *CaseEvent) describeCrewDates(source, crew string, from, to CrewDates, marked bool) {
	switch source {
	case "date_confirmed":
		event.What = "確認進場日期 " + slashedDates(from)
	case "date_changed":
		event.Who = byDesigner
		event.What = fmt.Sprintf("改%s的進場日期：%s 改到 %s", crew, slashedDates(from), slashedDates(to))
		if event.PrivateNote != "" {
			event.Detail = crew + "要求改期"
		}
		if marked {
			event.Unknown = "師傅原本確認過舊日期，確認的時間沒有留下。"
		}
	case "date_asked":
		event.What = fmt.Sprintf("想改進場日期：%s 改到 %s", slashedDates(from), slashedDates(to))
	case "date_phoned":
		event.Kind, event.Who = EventDateConfirmed, byDesigner
		event.What = fmt.Sprintf("電話跟%s確認進場日期 %s", crew, slashedDates(from))
	case "date_told":
		event.Who, event.What = byDesigner, "傳進場日期給"+crew+"："+slashedDates(from)
	case "called_off":
		event.Kind, event.Who, event.What = EventDateChanged, byDesigner, crew+"不用再進場"
	case "crew_done":
		event.What = "回報完工"
	case "crew_left":
		event.Kind, event.What = EventTakenOver, "離開前看過工地，都好了"
		if marked {
			event.What = "最後離開，看過工地都好了"
		}
	case "visit_answered":
		event.Kind = EventDateConfirmed
		switch VisitAskAnswer(from.EndsOn) {
		case VisitAskYes:
			event.What = "說這天能來：" + slashed(to.EndsOn)
		case VisitAskNo:
			event.Kind, event.What = EventDateAsked, "說這天不能來："+slashed(to.EndsOn)
		default:
			event.Kind, event.What = EventDateAsked, "說能來，但要改到 "+slashed(to.EndsOn)
		}
	}
}

func slashedDates(dates CrewDates) string {
	if dates.StartsOn == dates.EndsOn {
		return slashed(dates.StartsOn)
	}
	return slashed(dates.StartsOn) + "～" + monthDay(dates.EndsOn)
}

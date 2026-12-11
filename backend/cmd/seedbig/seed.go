package main

import (
	"context"
	"database/sql"
	"fmt"
	"strconv"
	"strings"
	"time"
)

const tradeList = `ARRAY['保護工程','拆除','水電','泥作','木作','油漆','系統櫃','清潔']`

var seedStatements = []string{
	`INSERT INTO crew_contacts (name, trades, phone, line_id, note, created_at, updated_at)
	 SELECT '師傅' || n, (` + tradeList + `)[n % 8 + 1], '0912' || lpad(n::text, 6, '0'), '', '', :now, :now
	 FROM generate_series(1, 20) n`,

	`INSERT INTO cases (name, client_name, client_phone, address, area_ping, notes, created_at, updated_at,
	                    archived_at, accepted_at, accepted_by, warranty_start, start_on, finish_on)
	 SELECT (ARRAY['大安區','信義區','中山區','板橋區','新店區'])[n % 5 + 1] || '住宅翻修 ' || n,
	        '王' || n || '先生', '09' || lpad(n::text, 8, '0'), '台北市某路 ' || n || ' 號', 20 + n % 30, '',
	        to_char(d.start_on - 30, 'YYYY-MM-DD') || 'T01:00:00Z', to_char(d.start_on + 90, 'YYYY-MM-DD') || 'T01:00:00Z',
	        CASE WHEN n % 4 <> 0 THEN to_char(d.start_on + 120, 'YYYY-MM-DD') || 'T01:00:00Z' END,
	        CASE WHEN n % 4 <> 0 THEN to_char(d.start_on + 95, 'YYYY-MM-DD') || 'T01:00:00Z' END,
	        CASE WHEN n % 4 <> 0 THEN '王' || n || '先生' ELSE '' END,
	        CASE WHEN n % 4 <> 0 THEN to_char(d.start_on + 95, 'YYYY-MM-DD') ELSE '' END,
	        to_char(d.start_on, 'YYYY-MM-DD'), to_char(d.start_on + 90, 'YYYY-MM-DD')
	 FROM generate_series(1, :cases::int) n,
	      LATERAL (SELECT CASE WHEN n % 4 = 0 THEN :day::date - (n % 60) ELSE :day::date - (n * 3 + 130) END AS start_on) d`,

	`INSERT INTO quotes (case_id, version, status, created_at, sent_at, confirmed_at, confirmed_by, terms)
	 SELECT c.id, v, CASE WHEN v = 3 THEN 'confirmed' ELSE 'sent' END,
	        to_char(c.start_on::date - 40 + v * 3, 'YYYY-MM-DD') || 'T02:00:00Z',
	        to_char(c.start_on::date - 40 + v * 3, 'YYYY-MM-DD') || 'T03:00:00Z',
	        CASE WHEN v = 3 THEN to_char(c.start_on::date - 30, 'YYYY-MM-DD') || 'T04:00:00Z' END,
	        CASE WHEN v = 3 THEN c.client_name ELSE '' END, '付款依工程進度'
	 FROM cases c CROSS JOIN generate_series(1, 3) v`,

	`INSERT INTO line_items (owner_kind, owner_id, position, trade, name, unit, quantity_milli, unit_price, unit_cost, brand_model, note)
	 SELECT 'quote', q.id, i, (` + tradeList + `)[i % 8 + 1], '項目 ' || i || ' 施作', CASE WHEN i % 3 = 0 THEN '坪' ELSE '式' END,
	        1000 * (i % 5 + 1), 1000 * ((i * 37) % 50 + 5), 700 * ((i * 37) % 50 + 5), '', ''
	 FROM quotes q CROSS JOIN generate_series(1, 30) i`,

	`INSERT INTO change_orders (case_id, number, title, reason, status, created_at, sent_at, decided_at, decided_by, reject_reason)
	 SELECT c.id, k, '追加工程 ' || k, '業主要求',
	        CASE WHEN k = 4 THEN 'rejected' WHEN k = 5 AND c.archived_at IS NULL THEN 'sent' ELSE 'approved' END,
	        to_char(c.start_on::date + k * 10, 'YYYY-MM-DD') || 'T02:00:00Z',
	        to_char(c.start_on::date + k * 10, 'YYYY-MM-DD') || 'T03:00:00Z',
	        CASE WHEN k = 5 AND c.archived_at IS NULL THEN NULL ELSE to_char(c.start_on::date + k * 10 + 1, 'YYYY-MM-DD') || 'T04:00:00Z' END,
	        CASE WHEN k = 5 AND c.archived_at IS NULL THEN '' ELSE c.client_name END,
	        CASE WHEN k = 4 THEN '預算不足' ELSE '' END
	 FROM cases c CROSS JOIN generate_series(1, 5) k`,

	`INSERT INTO line_items (owner_kind, owner_id, position, trade, name, unit, quantity_milli, unit_price, unit_cost, brand_model, note)
	 SELECT 'change_order', o.id, i, (` + tradeList + `)[(o.number + i) % 8 + 1], '追加項目 ' || i, '式', 1000, 5000 * i, 3500 * i, '', ''
	 FROM change_orders o CROSS JOIN generate_series(1, 3) i`,

	`UPDATE quotes q SET total = s.total
	 FROM (SELECT owner_id, SUM(quantity_milli * unit_price / 1000) AS total FROM line_items WHERE owner_kind = 'quote' GROUP BY owner_id) s
	 WHERE s.owner_id = q.id`,

	`UPDATE change_orders o SET total = s.total
	 FROM (SELECT owner_id, SUM(quantity_milli * unit_price / 1000) AS total FROM line_items WHERE owner_kind = 'change_order' GROUP BY owner_id) s
	 WHERE s.owner_id = o.id`,

	`INSERT INTO payment_milestones (case_id, position, name, amount, requested_at, paid_at, paid_amount, paid_recorded_at)
	 SELECT c.id, p, (ARRAY['訂金','水電完工','泥作完工','木作完工','油漆完工','尾款'])[p], q.total / 6,
	        CASE WHEN c.archived_at IS NOT NULL OR p <= 4 THEN to_char(c.start_on::date + p * 15, 'YYYY-MM-DD') || 'T02:00:00Z' END,
	        CASE WHEN c.archived_at IS NOT NULL OR p <= 3 THEN to_char(c.start_on::date + p * 15 + 3, 'YYYY-MM-DD') END,
	        CASE WHEN c.archived_at IS NOT NULL OR p <= 3 THEN q.total / 6 ELSE 0 END,
	        CASE WHEN c.archived_at IS NOT NULL OR p <= 3 THEN to_char(c.start_on::date + p * 15 + 3, 'YYYY-MM-DD') || 'T05:00:00Z' END
	 FROM cases c JOIN quotes q ON q.case_id = c.id AND q.version = 3 CROSS JOIN generate_series(1, 6) p`,

	`INSERT INTO milestone_payments (milestone_id, paid_at, amount, receipt_no, recorded_at, method)
	 SELECT m.id, m.paid_at, m.paid_amount, '', m.paid_recorded_at, 'transfer'
	 FROM payment_milestones m WHERE m.paid_at IS NOT NULL`,

	`INSERT INTO site_logs (case_id, log_date, summary, concealed_work, created_at)
	 SELECT c.id, to_char(c.start_on::date + i, 'YYYY-MM-DD'), (` + tradeList + `)[i % 8 + 1] || '施工中，今日進度 ' || i || '，現場整潔',
	        CASE WHEN i % 7 = 0 THEN 1 ELSE 0 END, to_char(c.start_on::date + i, 'YYYY-MM-DD') || 'T09:00:00Z'
	 FROM cases c CROSS JOIN generate_series(1, :logs::int) i`,

	`INSERT INTO photos (case_id, file_name, content_type, site_log_id, created_at)
	 SELECT l.case_id, 'seed-' || l.id || '-' || k || '.jpg', 'image/jpeg', l.id, l.created_at
	 FROM site_logs l CROSS JOIN generate_series(1, 2) k`,

	`INSERT INTO crew_assignments (case_id, trade, crew_name, crew_phone, starts_on, ends_on, note, created_at, confirmed_at, confirmed_by, done_at, done_by)
	 SELECT c.id, (` + tradeList + `)[i % 8 + 1], '師傅' || ((c.id + i) % 20 + 1), '0912' || lpad(((c.id + i) % 20 + 1)::text, 6, '0'),
	        to_char(c.start_on::date + i * 8, 'YYYY-MM-DD'), to_char(c.start_on::date + i * 8 + 5, 'YYYY-MM-DD'), '',
	        to_char(c.start_on::date - 5, 'YYYY-MM-DD') || 'T02:00:00Z',
	        to_char(c.start_on::date - 3, 'YYYY-MM-DD') || 'T02:00:00Z', '師傅',
	        CASE WHEN c.start_on::date + i * 8 + 5 < :day::date THEN to_char(c.start_on::date + i * 8 + 5, 'YYYY-MM-DD') || 'T10:00:00Z' END,
	        CASE WHEN c.start_on::date + i * 8 + 5 < :day::date THEN '師傅' ELSE '' END
	 FROM cases c CROSS JOIN generate_series(1, 10) i`,

	`INSERT INTO case_expenses (case_id, spent_on, payee, trade, amount, note, created_at, paid, paid_on)
	 SELECT c.id, to_char(c.start_on::date + i * 3, 'YYYY-MM-DD'), '師傅' || ((c.id + i) % 20 + 1), (` + tradeList + `)[i % 8 + 1],
	        3000 * (i % 9 + 1), '', to_char(c.start_on::date + i * 3, 'YYYY-MM-DD') || 'T10:00:00Z',
	        CASE WHEN c.archived_at IS NOT NULL OR i % 4 <> 0 THEN 1 ELSE 0 END,
	        CASE WHEN c.archived_at IS NOT NULL OR i % 4 <> 0 THEN to_char(c.start_on::date + i * 3, 'YYYY-MM-DD') END
	 FROM cases c CROSS JOIN generate_series(1, 30) i`,

	`INSERT INTO case_todos (case_id, title, due_on, done_at, created_at)
	 SELECT c.id, '待辦事項 ' || i, to_char(c.start_on::date + i * 10, 'YYYY-MM-DD'),
	        CASE WHEN c.archived_at IS NOT NULL OR i <= 2 THEN to_char(c.start_on::date + i * 10, 'YYYY-MM-DD') || 'T10:00:00Z' END,
	        to_char(c.start_on::date, 'YYYY-MM-DD') || 'T10:00:00Z'
	 FROM cases c CROSS JOIN generate_series(1, 5) i`,

	`INSERT INTO punch_items (case_id, location, description, trade, status, created_at, fixed_at)
	 SELECT c.id, '客廳', '缺失 ' || i, (` + tradeList + `)[i % 8 + 1],
	        CASE WHEN c.archived_at IS NOT NULL THEN 'fixed' ELSE 'open' END,
	        to_char(c.start_on::date + 80, 'YYYY-MM-DD') || 'T10:00:00Z',
	        CASE WHEN c.archived_at IS NOT NULL THEN to_char(c.start_on::date + 88, 'YYYY-MM-DD') || 'T10:00:00Z' END
	 FROM cases c CROSS JOIN generate_series(1, 5) i`,

	`INSERT INTO material_selections (case_id, location, item, spec, note, status, created_at, confirmed_at, confirmed_by)
	 SELECT c.id, '主臥', '地板 ' || i, '超耐磨木地板 款式 ' || i, '', 'confirmed',
	        to_char(c.start_on::date - 10, 'YYYY-MM-DD') || 'T10:00:00Z', to_char(c.start_on::date - 8, 'YYYY-MM-DD') || 'T10:00:00Z', c.client_name
	 FROM cases c CROSS JOIN generate_series(1, 5) i`,

	`INSERT INTO line_messages (case_id, chat_name, sent_date, sent_time, sender, body, fingerprint, imported_at)
	 SELECT c.id, c.client_name, to_char(c.start_on::date + i, 'YYYY-MM-DD'), '10:00', c.client_name,
	        '請問今天' || (` + tradeList + `)[i % 8 + 1] || '進度如何？', md5(c.id || '-' || i), :now
	 FROM cases c CROSS JOIN generate_series(1, 20) i`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('quote-' || q.id), q.case_id, 'quote', q.id, q.created_at FROM quotes q`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('co-' || o.id), o.case_id, 'change_order', o.id, o.created_at FROM change_orders o`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('progress-' || c.id), c.id, 'progress', c.id, c.created_at FROM cases c`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('payment-' || m.id), m.case_id, 'payment', m.id, m.requested_at FROM payment_milestones m WHERE m.requested_at IS NOT NULL`,
}

func seed(ctx context.Context, db *sql.DB, cases, siteLogsPerCase int, today time.Time) error {
	var existing int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM cases`).Scan(&existing); err != nil {
		return fmt.Errorf("count cases: %w", err)
	}
	if existing > 0 {
		return fmt.Errorf("database already has %d cases; seed an empty database", existing)
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	params := strings.NewReplacer(
		":now", "'"+today.UTC().Format(time.RFC3339)+"'",
		":day", "'"+today.Format(time.DateOnly)+"'",
		":cases", strconv.Itoa(cases),
		":logs", strconv.Itoa(siteLogsPerCase),
	)
	for i, statement := range seedStatements {
		if _, err := tx.ExecContext(ctx, params.Replace(statement)); err != nil {
			return fmt.Errorf("seed statement %d: %w", i, err)
		}
	}
	return tx.Commit()
}

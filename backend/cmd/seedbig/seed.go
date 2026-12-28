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
	 SELECT c.id, v, CASE WHEN v <= 3 THEN 'confirmed' ELSE 'sent' END,
	        to_char(c.start_on::date - 40 + v * 3, 'YYYY-MM-DD') || 'T02:00:00Z',
	        to_char(c.start_on::date - 40 + v * 3, 'YYYY-MM-DD') || 'T03:00:00Z',
	        CASE WHEN v <= 3 THEN to_char(c.start_on::date - 39 + v * 3, 'YYYY-MM-DD') || 'T04:00:00Z' END,
	        CASE WHEN v <= 3 THEN c.client_name ELSE '' END, '付款依工程進度'
	 FROM cases c CROSS JOIN generate_series(1, 4) v WHERE v <= 3 OR c.archived_at IS NULL`,

	`INSERT INTO line_items (owner_kind, owner_id, position, trade, name, unit, quantity_milli, unit_price, unit_cost, brand_model, note)
	 SELECT 'quote', q.id, i, (` + tradeList + `)[i % 8 + 1], '項目 ' || i || ' 施作', CASE WHEN i % 3 = 0 THEN '坪' ELSE '式' END,
	        1000 * (i % 5 + 1), 1000 * ((i * 37) % 50 + 5), 700 * ((i * 37) % 50 + 5), '', ''
	 FROM quotes q CROSS JOIN generate_series(1, 30) i`,

	`INSERT INTO change_orders (case_id, number, title, reason, status, created_at, sent_at, decided_at, decided_by, reject_reason)
	 SELECT c.id, k, '追加工程 ' || k, '業主要求',
	        CASE WHEN k = 4 THEN 'rejected' WHEN k = 5 AND c.archived_at IS NULL THEN 'sent' ELSE 'approved' END,
	        to_char(LEAST(c.start_on::date + k * 10, :day::date), 'YYYY-MM-DD') || 'T02:00:00Z',
	        to_char(LEAST(c.start_on::date + k * 10, :day::date), 'YYYY-MM-DD') || 'T03:00:00Z',
	        CASE WHEN k = 5 AND c.archived_at IS NULL THEN NULL ELSE to_char(LEAST(c.start_on::date + k * 10 + 1, :day::date), 'YYYY-MM-DD') || 'T04:00:00Z' END,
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
	 SELECT c.id, p, (ARRAY['訂金','水電完工','泥作完工','木作完工','油漆完工','尾款'])[p], s.amount,
	        CASE WHEN c.archived_at IS NOT NULL OR p <= 4 THEN to_char(LEAST(c.start_on::date + p * 15, :day::date), 'YYYY-MM-DD') || 'T02:00:00Z' END,
	        CASE WHEN c.archived_at IS NOT NULL OR p <= 3 THEN to_char(LEAST(c.start_on::date + p * 15 + 3, :day::date), 'YYYY-MM-DD') || 'T00:00:00Z' END,
	        CASE WHEN c.archived_at IS NOT NULL OR p <= 3 THEN s.amount ELSE 0 END,
	        CASE WHEN c.archived_at IS NOT NULL OR p <= 3 THEN to_char(LEAST(c.start_on::date + p * 15 + 3, :day::date), 'YYYY-MM-DD') || 'T05:00:00Z' END
	 FROM cases c
	 JOIN quotes q ON q.case_id = c.id AND q.version = 3
	 CROSS JOIN generate_series(1, 6) p
	 CROSS JOIN LATERAL (SELECT q.total + COALESCE((SELECT SUM(o.total) FROM change_orders o WHERE o.case_id = c.id AND o.status = 'approved'), 0)::bigint AS contract) t
	 CROSS JOIN LATERAL (SELECT CASE WHEN p = 6 THEN t.contract - t.contract / 6 * 5 ELSE t.contract / 6 END AS amount) s`,

	`INSERT INTO milestone_payments (milestone_id, paid_at, amount, receipt_no, recorded_at, method)
	 SELECT m.id, m.paid_at, m.paid_amount, '', m.paid_recorded_at, 'transfer'
	 FROM payment_milestones m WHERE m.paid_at IS NOT NULL`,

	`INSERT INTO site_logs (case_id, log_date, summary, concealed_work, created_at)
	 SELECT c.id, to_char(LEAST(c.start_on::date + i, :day::date), 'YYYY-MM-DD'), (` + tradeList + `)[i % 8 + 1] || '施工中，今日進度 ' || i || '，現場整潔',
	        CASE WHEN i % 7 = 0 THEN 1 ELSE 0 END, to_char(LEAST(c.start_on::date + i, :day::date), 'YYYY-MM-DD') || 'T09:00:00Z'
	 FROM cases c CROSS JOIN generate_series(1, :logs::int) i`,

	`INSERT INTO photos (case_id, file_name, content_type, site_log_id, created_at)
	 SELECT l.case_id, 'seed-' || l.id || '-' || k || '.jpg', 'image/jpeg', l.id, l.created_at
	 FROM site_logs l CROSS JOIN generate_series(1, 2) k`,

	`INSERT INTO crew_assignments (case_id, trade, crew_name, crew_phone, starts_on, ends_on, note, created_at, confirmed_at, confirmed_by, done_at, done_by)
	 SELECT c.id, (` + tradeList + `)[i % 8 + 1], '師傅' || ((c.id + i) % 20 + 1), '0912' || lpad(((c.id + i) % 20 + 1)::text, 6, '0'),
	        to_char(c.start_on::date + i * 8, 'YYYY-MM-DD'), to_char(c.start_on::date + i * 8 + 5, 'YYYY-MM-DD'), '',
	        to_char(c.start_on::date - 5, 'YYYY-MM-DD') || 'T02:00:00Z',
	        to_char(c.start_on::date - 3, 'YYYY-MM-DD') || 'T02:00:00Z', '師傅',
	        CASE WHEN c.start_on::date + i * 8 + 5 < :day::date THEN to_char(LEAST(c.start_on::date + i * 8 + 5, :day::date), 'YYYY-MM-DD') || 'T10:00:00Z' END,
	        CASE WHEN c.start_on::date + i * 8 + 5 < :day::date THEN '師傅' ELSE '' END
	 FROM cases c CROSS JOIN generate_series(1, 10) i`,

	`INSERT INTO case_expenses (case_id, spent_on, payee, trade, amount, note, created_at, paid, paid_on)
	 SELECT c.id, to_char(LEAST(c.start_on::date + i * 3, :day::date), 'YYYY-MM-DD'), '師傅' || ((c.id + i) % 20 + 1), (` + tradeList + `)[i % 8 + 1],
	        3000 * (i % 9 + 1), '', to_char(LEAST(c.start_on::date + i * 3, :day::date), 'YYYY-MM-DD') || 'T10:00:00Z',
	        CASE WHEN c.archived_at IS NOT NULL OR i % 4 <> 0 THEN 1 ELSE 0 END,
	        CASE WHEN c.archived_at IS NOT NULL OR i % 4 <> 0 THEN to_char(LEAST(c.start_on::date + i * 3, :day::date), 'YYYY-MM-DD') END
	 FROM cases c CROSS JOIN generate_series(1, 30) i`,

	`INSERT INTO case_todos (case_id, title, due_on, done_at, created_at)
	 SELECT c.id, '待辦事項 ' || i, to_char(c.start_on::date + i * 10, 'YYYY-MM-DD'),
	        CASE WHEN c.archived_at IS NOT NULL OR i <= 2 THEN to_char(LEAST(c.start_on::date + i * 10, :day::date), 'YYYY-MM-DD') || 'T10:00:00Z' END,
	        to_char(c.start_on::date, 'YYYY-MM-DD') || 'T10:00:00Z'
	 FROM cases c CROSS JOIN generate_series(1, 5) i`,

	`INSERT INTO punch_items (case_id, location, description, trade, status, created_at, fixed_at)
	 SELECT c.id, '客廳', '缺失 ' || i, (` + tradeList + `)[i % 8 + 1],
	        CASE WHEN c.archived_at IS NOT NULL THEN 'fixed' ELSE 'open' END,
	        to_char(LEAST(c.start_on::date + 80, :day::date), 'YYYY-MM-DD') || 'T10:00:00Z',
	        CASE WHEN c.archived_at IS NOT NULL THEN to_char(LEAST(c.start_on::date + 88, :day::date), 'YYYY-MM-DD') || 'T10:00:00Z' END
	 FROM cases c CROSS JOIN generate_series(1, 5) i`,

	`INSERT INTO material_selections (case_id, location, item, spec, note, trade, status, created_at, confirmed_at, confirmed_by)
	 SELECT c.id, '主臥', '地板 ' || i, '超耐磨木地板 款式 ' || i, '', '木作', 'confirmed',
	        to_char(c.start_on::date - 10, 'YYYY-MM-DD') || 'T10:00:00Z', to_char(c.start_on::date - 8, 'YYYY-MM-DD') || 'T10:00:00Z', c.client_name
	 FROM cases c CROSS JOIN generate_series(1, 5) i`,

	`INSERT INTO line_messages (case_id, chat_name, sent_date, sent_time, sender, body, fingerprint, imported_at)
	 SELECT c.id, c.client_name, to_char(LEAST(c.start_on::date + i, :day::date), 'YYYY-MM-DD'), '10:00', c.client_name,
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

	`UPDATE crew_contacts SET statement_token = md5('statement-' || id), schedule_token = md5('crew-schedule-' || id),
	        statement_last_opened_at = :now, statement_open_count = 1`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('crew-' || a.id), a.case_id, 'crew', a.id, a.created_at FROM crew_assignments a`,

	`INSERT INTO studio_profile (id, name, phone, issues_invoices, updated_at) VALUES (1, '量測工作室', '0223456789', true, :now)`,

	`UPDATE milestone_payments p SET receipt_no = 'AB' || lpad(p.id::text, 8, '0')
	 FROM payment_milestones m JOIN cases c ON c.id = m.case_id
	 WHERE m.id = p.milestone_id AND c.archived_at IS NOT NULL AND c.id % 8 <> 1`,

	`UPDATE quotes q SET valid_until = to_char(q.sent_at::date + 30, 'YYYY-MM-DD'),
	        last_reminded_at = CASE WHEN q.status = 'sent' THEN to_char(q.sent_at::date + 7, 'YYYY-MM-DD') || 'T02:00:00Z' END,
	        remind_count = CASE WHEN q.status = 'sent' THEN 1 ELSE 0 END`,

	`UPDATE change_orders SET last_reminded_at = :now, remind_count = 2 WHERE status = 'sent'`,

	`UPDATE payment_milestones SET last_reminded_at = :now, remind_count = 1 WHERE requested_at IS NOT NULL AND paid_at IS NULL`,

	`INSERT INTO crew_claims (case_id, crew_assignment_id, amount, description, claimant, status, return_reason, expense_id, created_at, resolved_at)
	 SELECT a.case_id, a.id, 2000 * k, '代墊材料 ' || k, a.crew_name,
	        (ARRAY['recorded','returned','pending'])[k],
	        CASE WHEN k = 2 THEN '缺收據' ELSE '' END,
	        CASE WHEN k = 1 THEN (SELECT e.id FROM case_expenses e WHERE e.case_id = a.case_id ORDER BY e.id OFFSET a.rank LIMIT 1) END,
	        to_char(LEAST(a.starts_on::date + 2, :day::date), 'YYYY-MM-DD') || 'T08:00:00Z',
	        CASE WHEN k < 3 THEN to_char(LEAST(a.starts_on::date + 3, :day::date), 'YYYY-MM-DD') || 'T08:00:00Z' END
	 FROM (SELECT x.*, row_number() OVER (PARTITION BY x.case_id ORDER BY x.id) - 1 AS rank FROM crew_assignments x) a
	 CROSS JOIN generate_series(1, 3) k`,

	`INSERT INTO crew_requests (case_id, crew_assignment_id, item, quantity, needed_on, requester, status, reply, created_at, handled_at)
	 SELECT a.case_id, a.id, '矽利康', '2 支', a.starts_on, a.crew_name,
	        CASE WHEN a.done_at IS NULL THEN 'open' ELSE 'handled' END, '', a.created_at,
	        CASE WHEN a.done_at IS NULL THEN NULL ELSE a.done_at END
	 FROM crew_assignments a`,

	`INSERT INTO crew_issues (case_id, crew_assignment_id, description, waiting, reporter, status, reply, created_at, handled_at)
	 SELECT a.case_id, a.id, '牆內有舊水管，跟圖面位置不同', a.id % 2 = 0, a.crew_name,
	        CASE WHEN a.done_at IS NULL THEN 'open' ELSE 'handled' END, CASE WHEN a.done_at IS NULL THEN '' ELSE '往左移 10 公分' END, a.created_at, a.done_at
	 FROM crew_assignments a WHERE a.id % 3 = 0`,

	`INSERT INTO crew_take_overs (crew_assignment_id, after_trade, lines, taken_by, taken_at, fine, crew_issue_id)
	 SELECT a.id, '木作', '["板子接縫有留縫，沒有翹起來","釘頭沒有凸出來","轉角平直，沒有撞凹"]', a.crew_name, a.created_at, i.id IS NULL, i.id
	 FROM crew_assignments a LEFT JOIN crew_issues i ON i.crew_assignment_id = a.id WHERE a.done_at IS NOT NULL AND a.crew_name <> ''`,

	`INSERT INTO site_leave_checks (case_id, crew_assignment_id, work_on, lines, was_last, checked_by, checked_at)
	 SELECT a.case_id, a.id, a.ends_on, '["水龍頭關緊，沒有滴水","用完的電都關了，延長線拔掉","垃圾帶走或集中好"]', a.id % 2 = 0, a.crew_name, a.done_at
	 FROM crew_assignments a WHERE a.done_at IS NOT NULL AND a.crew_name <> ''`,

	`INSERT INTO case_appointments (case_id, starts_on, starts_at, title, place, note, created_at)
	 SELECT c.id, to_char(:day::date + ((c.id + i * 5) % 40)::int - 10, 'YYYY-MM-DD'), '14:00', '現場會議 ' || i, c.address, '', :now
	 FROM cases c CROSS JOIN generate_series(1, 3) i`,

	`INSERT INTO design_steps (case_id, kind, name, due_on, done_at, created_at)
	 SELECT c.id, (ARRAY['measure','layout','proposal','revision','drawings','quote'])[i], (ARRAY['丈量','平面配置','提案與風格','依意見修圖','施工圖','報價與簽約'])[i],
	        to_char(:day::date + i * 5 - 12, 'YYYY-MM-DD'), CASE WHEN i < 3 THEN :now END, :now
	 FROM cases c CROSS JOIN generate_series(1, 6) i`,

	`INSERT INTO client_intakes (token, label, contact_name, phone, address, area_ping, budget, house_type, spaces, finish_by,
	                             created_at, submitted_at, updated_at, case_id, converted_at, last_opened_at, open_count, last_reminded_at, remind_count, lifestyle)
	 SELECT md5('intake-' || n), '新客 ' || n,
	        CASE WHEN n % 4 >= 2 THEN '林' || n || '小姐' ELSE '' END,
	        CASE WHEN n % 4 >= 2 THEN '0933' || lpad(n::text, 6, '0') ELSE '' END,
	        CASE WHEN n % 4 >= 2 THEN '新北市某路 ' || n || ' 號' ELSE '' END,
	        CASE WHEN n % 4 >= 2 THEN 25 ELSE 0 END, CASE WHEN n % 4 >= 2 THEN 1500000 ELSE 0 END,
	        CASE WHEN n % 4 >= 2 THEN 'resale' ELSE '' END, CASE WHEN n % 4 >= 2 THEN '客廳,主臥' ELSE '' END, '',
	        to_char(:day::date - n, 'YYYY-MM-DD') || 'T01:00:00Z',
	        CASE WHEN n % 4 >= 2 THEN to_char(:day::date - n + 1, 'YYYY-MM-DD') || 'T01:00:00Z' END,
	        CASE WHEN n % 4 >= 2 THEN to_char(:day::date - n + 1, 'YYYY-MM-DD') || 'T01:00:00Z' END,
	        CASE WHEN n % 4 = 3 THEN (SELECT c.id FROM cases c ORDER BY c.id OFFSET n LIMIT 1) END,
	        CASE WHEN n % 4 = 3 THEN to_char(:day::date - n + 2, 'YYYY-MM-DD') || 'T01:00:00Z' END,
	        CASE WHEN n % 4 = 1 THEN to_char(:day::date - n % 3, 'YYYY-MM-DD') || 'T01:00:00Z' END,
	        CASE WHEN n % 4 = 1 THEN 2 ELSE 0 END,
	        CASE WHEN n % 4 = 1 THEN to_char(:day::date - n, 'YYYY-MM-DD') || 'T03:00:00Z' END,
	        CASE WHEN n % 4 = 1 THEN 1 ELSE 0 END,
	        CASE WHEN n % 4 = 2 THEN '{"adults": 2, "children": 1, "pets": ["cat"], "cooking": "daily", "storage": ["clothes", "hidden"], "keepItems": ["piano"], "stylesLiked": ["nordic", "cream"], "stylesDisliked": ["industrial"]}'::jsonb ELSE '{}'::jsonb END
	 FROM generate_series(1, :intakes::int) n`,

	`INSERT INTO client_intake_photos (intake_id, file_name, content_type, kept, created_at)
	 SELECT i.id, 'intake-' || i.id || '-' || k || '.jpg', 'image/jpeg', false, i.created_at
	 FROM client_intakes i CROSS JOIN generate_series(1, 3) k WHERE i.submitted_at IS NOT NULL`,

	`INSERT INTO crew_name_dismissals (name, dismissed_at)
	 SELECT '臨時工' || n, :now FROM generate_series(1, 10) n`,

	`INSERT INTO materials (trade, name, spec, vendor, vendor_contact, price, unit, note, created_at, updated_at)
	 SELECT (` + tradeList + `)[n % 8 + 1], '材料 ' || n, '規格 ' || n, '廠商 ' || (n % 10), '0223' || lpad(n::text, 6, '0'), 100 * n, '坪', '', :now, :now
	 FROM generate_series(1, 80) n`,

	`INSERT INTO material_photos (material_id, file_name, content_type, created_at)
	 SELECT m.id, 'material-' || m.id || '-' || k || '.jpg', 'image/jpeg', :now FROM materials m CROSS JOIN generate_series(1, 2) k`,

	`INSERT INTO material_selections (case_id, location, item, spec, note, trade, status, created_at)
	 SELECT c.id, '客浴', '壁磚 ' || i, '款式 ' || i, '', (` + tradeList + `)[i % 8 + 1], 'draft', :now
	 FROM cases c CROSS JOIN generate_series(1, 5) i WHERE c.archived_at IS NULL`,

	`INSERT INTO design_proposals (case_id, group_id, version, title, status, created_at, updated_at, sent_at, confirmed_at, confirmed_by)
	 SELECT c.id, -(c.id * 2 + g), v, (ARRAY['客廳風格','主臥風格'])[g], CASE WHEN v = 2 THEN 'confirmed' ELSE 'sent' END,
	        c.created_at, c.created_at, c.created_at, CASE WHEN v = 2 THEN c.created_at END, CASE WHEN v = 2 THEN c.client_name ELSE '' END
	 FROM cases c CROSS JOIN generate_series(1, 2) g CROSS JOIN generate_series(1, 3) v WHERE v <= 2 OR c.archived_at IS NULL
	 ORDER BY c.id, g, v`,

	`UPDATE design_proposals p SET group_id = first.id FROM design_proposals first WHERE first.group_id = p.group_id AND first.version = 1`,

	`INSERT INTO design_proposal_options (proposal_id, position, name, chosen)
	 SELECT p.id, k, '方案 ' || chr(65 + k), p.status = 'confirmed' AND k = 0 FROM design_proposals p CROSS JOIN generate_series(0, 1) k`,

	`INSERT INTO design_proposal_sections (option_id, position, name, description, colors)
	 SELECT o.id, k, (ARRAY['客廳','餐廳'])[k + 1], '溫潤木質', '[{"name":"胡桃木","hex":"#6b4a32"}]' FROM design_proposal_options o CROSS JOIN generate_series(0, 1) k`,

	`INSERT INTO design_proposal_items (section_id, position, photo_id, title)
	 SELECT s.id, photo.rank, photo.id, '參考圖'
	 FROM design_proposal_sections s JOIN design_proposal_options o ON o.id = s.option_id JOIN design_proposals p ON p.id = o.proposal_id
	 CROSS JOIN LATERAL (SELECT f.id, row_number() OVER (ORDER BY f.id) - 1 AS rank FROM photos f WHERE f.case_id = p.case_id ORDER BY f.id LIMIT 4) photo`,

	`INSERT INTO design_agreements (case_id, version, status, fee_mode, lump_sum, fee, total, deliverables, terms, installments, created_at, updated_at, sent_at, confirmed_at, confirmed_by)
	 SELECT c.id, v, CASE WHEN v = 1 THEN 'confirmed' ELSE 'sent' END, 'lump', 100000, 100000, 100000,
	        '[{"name":"平面配置圖","count":1,"unit":"張"},{"name":"施工圖","count":1,"unit":"套"}]', '只包含設計服務',
	        '[{"name":"簽約","percent":50,"amount":50000},{"name":"施工圖交付","percent":50,"amount":50000}]',
	        c.created_at, c.created_at, c.created_at, CASE WHEN v = 1 THEN c.created_at END, CASE WHEN v = 1 THEN c.client_name ELSE '' END
	 FROM cases c CROSS JOIN generate_series(1, 2) v WHERE v = 1 OR c.archived_at IS NULL`,

	`INSERT INTO payment_milestones (case_id, position, name, amount, kind, design_agreement_id)
	 SELECT a.case_id, i, (ARRAY['簽約','施工圖交付'])[i + 1], 50000, 'design', a.id
	 FROM design_agreements a CROSS JOIN generate_series(0, 1) i WHERE a.status = 'confirmed'`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('proposal-' || p.id), p.case_id, 'proposal', p.id, p.created_at FROM design_proposals p`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('design-agreement-' || a.id), a.case_id, 'design_agreement', a.id, a.created_at FROM design_agreements a`,

	`INSERT INTO case_estimates (case_id, version, status, area_milli, house_type, level, lines, raises, lowers, low_total, high_total, created_at, updated_at, sent_at)
	 SELECT c.id, 1, 'sent', 28500, 'resale', 'standard',
	        '[{"name":"水電","included":true,"low":310000,"high":400000,"basis":"manual","cases":0},{"name":"木作","included":true,"low":400000,"high":550000,"basis":"manual","cases":0},{"name":"冷氣","included":false,"low":0,"high":0,"basis":"","cases":0}]',
	        '增加訂製櫃體', '保留還能用的地板', 710000, 950000, c.created_at, c.created_at, c.created_at
	 FROM cases c WHERE c.archived_at IS NULL`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('estimate-' || e.id), e.case_id, 'estimate', e.id, e.created_at FROM case_estimates e`,

	`INSERT INTO change_orders (case_id, number, title, reason, status, created_at)
	 SELECT c.id, 5 + k, '現場追加 ' || k, '現場問題', 'draft', :now
	 FROM cases c CROSS JOIN generate_series(1, 2) k WHERE c.archived_at IS NULL`,

	`INSERT INTO line_items (owner_kind, owner_id, position, trade, name, unit, quantity_milli, unit_price, unit_cost, brand_model, note)
	 SELECT 'change_order', o.id, i, (` + tradeList + `)[i % 8 + 1], '現場項目 ' || i, '式', 1000, 4000 * i, 2800 * i, '', ''
	 FROM change_orders o CROSS JOIN generate_series(1, 3) i WHERE o.status = 'draft'`,

	`UPDATE change_orders o SET total = 24000 WHERE o.status = 'draft'`,

	`UPDATE crew_issues i SET change_order_id = o.id, status = 'handled', waiting = true, handled_at = :now, reply = '報追加後再做'
	 FROM (SELECT case_id, id, row_number() OVER (PARTITION BY case_id ORDER BY id) AS rank FROM crew_issues) n
	 JOIN change_orders o ON o.case_id = n.case_id AND (n.rank = 1 AND o.number = 1 OR n.rank = 2 AND o.number = 6)
	 WHERE i.id = n.id`,

	`INSERT INTO client_requests (case_id, location, description, requester, status, reply, change_order_id, created_at, resolved_at, source_kind, source_id)
	 SELECT c.id, (ARRAY['客廳','主臥','廚房','報價單'])[k], '想請問插座能不能多一組 ' || k, c.client_name,
	        (ARRAY['converted','declined','converted','received'])[k], CASE WHEN k = 4 THEN '' ELSE '已處理' END, o.id, c.created_at, CASE WHEN k < 4 THEN c.created_at END,
	        CASE WHEN k = 4 THEN 'quote' ELSE '' END, COALESCE(CASE WHEN k = 4 THEN q.id END, 0)
	 FROM cases c CROSS JOIN generate_series(1, 4) k
	 LEFT JOIN change_orders o ON o.case_id = c.id AND (k = 1 AND o.number = 2 OR k = 3 AND o.number = 7)
	 LEFT JOIN quotes q ON q.case_id = c.id AND q.status = 'sent' WHERE k < 4 OR c.archived_at IS NULL`,

	`INSERT INTO material_selections (case_id, location, item, spec, note, trade, status, created_at, confirmed_at, confirmed_by, rejected_at, rejected_by, client_comment, price_delta)
	 SELECT c.id, '客廳', '磁磚 ' || (i / 3), '款式 ' || i, '', (` + tradeList + `)[i % 8 + 1], s.status, c.created_at,
	        CASE WHEN s.status = 'confirmed' THEN c.created_at END, CASE WHEN s.status = 'confirmed' THEN c.client_name ELSE '' END,
	        CASE WHEN s.status = 'rejected' THEN c.created_at END, CASE WHEN s.status = 'rejected' THEN c.client_name ELSE '' END,
	        CASE WHEN s.status = 'declined' THEN '' ELSE '希望顏色再淺一點' END, 1500 * (i % 5 - 2)
	 FROM cases c CROSS JOIN generate_series(0, 23) i
	 CROSS JOIN LATERAL (SELECT CASE WHEN i >= 21 THEN 'rejected' WHEN i % 3 = 0 THEN 'confirmed' ELSE 'declined' END AS status) s`,

	`INSERT INTO photos (case_id, file_name, content_type, selection_id, created_at)
	 SELECT s.case_id, 'selection-' || s.id || '.jpg', 'image/jpeg', s.id, s.created_at FROM material_selections s`,

	`INSERT INTO photos (case_id, file_name, content_type, crew_issue_id, crew_issue_assignment_id, link_upload, created_at)
	 SELECT i.case_id, 'issue-' || i.id || '-' || k || '.jpg', 'image/jpeg', i.id, i.crew_assignment_id, true, i.created_at
	 FROM crew_issues i CROSS JOIN generate_series(1, 3) k`,

	`INSERT INTO case_documents (case_id, group_id, title, category, version, file_name, content_type, size_bytes, client_visible, created_at, trades)
	 SELECT c.id, -(c.id * 10 + g), (ARRAY['平面配置圖','水電圖','木作立面圖','天花板圖','合約'])[g], CASE WHEN g = 5 THEN 'contract' ELSE 'drawing' END, v,
	        'document-' || c.id || '-' || g || '-' || v || '.pdf', 'application/pdf', 800000, true, c.created_at, (ARRAY['','水電','木作',E'木作\n油漆',''])[g]
	 FROM cases c CROSS JOIN generate_series(1, 5) g CROSS JOIN generate_series(1, 2) v ORDER BY c.id, g, v`,

	`UPDATE case_documents d SET group_id = first.id FROM case_documents first WHERE first.group_id = d.group_id AND first.version = 1`,

	`INSERT INTO document_approvals (document_id, requested_at, confirmed_at, confirmed_by)
	 SELECT d.id, d.created_at, CASE WHEN c.archived_at IS NOT NULL THEN d.created_at END, CASE WHEN c.archived_at IS NOT NULL THEN c.client_name ELSE '' END
	 FROM case_documents d JOIN cases c ON c.id = d.case_id WHERE d.version = 2 AND d.category = 'drawing'`,

	`INSERT INTO material_orders (case_id, item, vendor, trade, ordered_on, expected_on, arrived_on, created_at, updated_at)
	 SELECT c.id, '訂料 ' || i, '廠商 ' || i, (` + tradeList + `)[i % 8 + 1], c.start_on, to_char(c.start_on::date + i * 8, 'YYYY-MM-DD'),
	        CASE WHEN c.archived_at IS NOT NULL OR i <= 4 THEN to_char(LEAST(c.start_on::date + i * 8, :day::date), 'YYYY-MM-DD') ELSE '' END, c.created_at, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 6) i`,

	`INSERT INTO case_deposits (case_id, payee, amount, paid_on, expected_refund_on, refunded_on, refunded_amount, created_at)
	 SELECT c.id, (ARRAY['管委會','師傅3'])[k], 20000, c.start_on, c.finish_on, CASE WHEN c.archived_at IS NOT NULL THEN c.finish_on ELSE '' END,
	        CASE WHEN c.archived_at IS NOT NULL THEN 20000 ELSE 0 END, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 2) k`,

	`INSERT INTO case_measurements (case_id, position, name, length_cm, width_cm, height_cm)
	 SELECT c.id, i, '空間 ' || i, 400, 300, 280 FROM cases c CROSS JOIN generate_series(0, 6) i`,

	`INSERT INTO case_surfaces (case_id, space, surface, selection_id, material, waste_percent, skipped, created_at)
	 SELECT c.id, '空間 ' || i, surface, CASE WHEN surface = 'floor' THEN (SELECT MIN(s.id) FROM material_selections s WHERE s.case_id = c.id) END, CASE WHEN surface = 'wall' THEN '得利 A123' ELSE '' END,
	        CASE WHEN surface = 'floor' THEN 10 ELSE 0 END, surface = 'skirting', c.created_at
	 FROM cases c CROSS JOIN generate_series(0, 6) i CROSS JOIN unnest(ARRAY['floor','wall','skirting']) surface`,

	`INSERT INTO client_supplied_items (case_id, name, needed_by, trade, status, status_by, created_at, updated_at)
	 SELECT c.id, '業主自備 ' || i, to_char(c.start_on::date + i * 12, 'YYYY-MM-DD'), '水電',
	        CASE WHEN c.archived_at IS NOT NULL OR i <= 2 THEN 'delivered' ELSE 'pending' END, CASE WHEN c.archived_at IS NOT NULL OR i <= 2 THEN 'client' ELSE '' END, c.created_at, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 4) i`,

	`INSERT INTO client_supplied_items (case_id, name, needs_size, size_asked_at, size_plan, brand_model, width_mm, depth_mm, height_mm, voltage, size_by, created_at, updated_at)
	 SELECT c.id, (ARRAY['冰箱','洗衣機','電視','床'])[i], TRUE, c.created_at, CASE WHEN i <= 2 THEN 'keep' ELSE '' END, CASE WHEN i = 1 THEN '國際牌 NR-D611' ELSE '' END,
	        CASE WHEN i <= 2 THEN 685 ELSE 0 END, CASE WHEN i <= 2 THEN 700 ELSE 0 END, CASE WHEN i = 1 THEN 1800 ELSE 0 END, CASE WHEN i = 1 THEN '110' ELSE '' END,
	        CASE WHEN i <= 2 THEN 'client' ELSE '' END, c.created_at, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 4) i`,

	`INSERT INTO meeting_notes (case_id, held_on, title, attendees, body, status, created_at, sent_at, confirmed_at, confirmed_by)
	 SELECT c.id, c.start_on, '討論 ' || i, c.client_name, repeat('水電插座位置與數量確認。', 20),
	        CASE WHEN c.archived_at IS NOT NULL OR i < 4 THEN 'confirmed' ELSE 'sent' END, c.created_at, c.created_at,
	        CASE WHEN c.archived_at IS NOT NULL OR i < 4 THEN c.created_at END, CASE WHEN c.archived_at IS NOT NULL OR i < 4 THEN c.client_name ELSE '' END
	 FROM cases c CROSS JOIN generate_series(1, 4) i`,

	`INSERT INTO signatures (kind, target_id, case_id, image, signed_at)
	 SELECT signed.kind, signed.id, signed.case_id, 'data:image/png;base64,iVBORw0KGgo' || repeat(md5(signed.kind || signed.id), 250), signed.signed_at
	 FROM (SELECT 'quote' AS kind, id, case_id, confirmed_at AS signed_at FROM quotes WHERE status = 'confirmed'
	       UNION ALL SELECT 'change_order', id, case_id, decided_at FROM change_orders WHERE status = 'approved'
	       UNION ALL SELECT 'design_agreement', id, case_id, confirmed_at FROM design_agreements WHERE status = 'confirmed') signed`,

	`INSERT INTO catalog_items (trade, name, unit, unit_price, unit_cost, use_count, updated_at)
	 SELECT (` + tradeList + `)[n % 8 + 1], '常用項目 ' || n, '式', 1000 * n, 700 * n, n % 20, :now FROM generate_series(1, 200) n`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5(kind || '-case-' || c.id), c.id, kind, c.id, c.created_at FROM cases c CROSS JOIN unnest(ARRAY['selections','acceptance','handover']) kind`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('meeting-' || m.id), m.case_id, 'meeting', m.id, m.created_at FROM meeting_notes m`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5('drawing-' || a.document_id), d.case_id, 'drawing_approval', a.document_id, a.requested_at
	 FROM document_approvals a JOIN case_documents d ON d.id = a.document_id`,

	`UPDATE case_documents d SET needs_crew_check = TRUE, note = '插座位置調整', revision_trades = d.trades
	 FROM cases c WHERE c.id = d.case_id AND c.archived_at IS NULL AND d.version = 2 AND d.category = 'drawing'`,

	`UPDATE share_links SET first_opened_at = created_at, last_opened_at = created_at, open_count = 1 WHERE kind = 'crew' AND target_id % 2 = 0`,

	`INSERT INTO crew_drawing_views (case_id, document_id, crew_assignment_id, trade, crew_name, viewed_at, viewed_by)
	 SELECT d.case_id, d.id, a.id, a.trade, a.crew_name, :now, a.crew_name
	 FROM case_documents d JOIN crew_assignments a ON a.case_id = d.case_id WHERE d.needs_crew_check AND a.id % 3 = 0`,

	`UPDATE materials SET lead_days = 7 + id % 30, name = CASE WHEN id <= 5 THEN '壁磚 ' || id ELSE name END, spec = CASE WHEN id <= 5 THEN '款式 ' || id ELSE spec END`,

	`UPDATE material_selections s SET decide_by_set = CASE WHEN s.id % 5 = 0 THEN to_char(:day::date + 7, 'YYYY-MM-DD') END, decide_seen_on = to_char(:day::date + 3, 'YYYY-MM-DD')
	 WHERE s.status = 'draft'`,

	`INSERT INTO selection_take_backs (case_id, selection_id, location, item, answer, spec, client_comment, answered_at, answered_by, taken_back_at, taken_back_by)
	 SELECT s.case_id, s.id, s.location, s.item, 'confirmed', s.spec, '想再看一次', :now, '業主', :now, '業主'
	 FROM material_selections s WHERE s.status = 'draft' AND s.id % 5 = 0`,

	`INSERT INTO studio_work_standards (id, lists, updated_at)
	 SELECT 1, json_agg(json_build_object('trade', trade, 'lines', json_build_array('完成面先做保護', '尺寸有疑問先問設計師', '每天收工前清理')))::text, :now FROM unnest(` + tradeList + `) trade`,

	`UPDATE crew_assignments SET work_standards = '["完成面先做保護","尺寸有疑問先問設計師","每天收工前清理"]',
	        known_starts_on = starts_on, known_ends_on = ends_on, known_confirmed = TRUE, dates_seen_at = confirmed_at`,

	`UPDATE crew_assignments SET known_starts_on = to_char(starts_on::date - 2, 'YYYY-MM-DD'), known_ends_on = to_char(ends_on::date - 2, 'YYYY-MM-DD'),
	        dates_changed_at = :now, dates_seen_at = NULL, confirmed_at = NULL, confirmed_by = '' WHERE done_at IS NULL AND id % 2 = 0`,

	`INSERT INTO crew_photo_items (case_id, crew_assignment_id, position, name, created_at)
	 SELECT a.case_id, a.id, i - 1, '封板前管線 ' || i, a.created_at FROM crew_assignments a CROSS JOIN generate_series(1, 4) i WHERE a.trade IN ('水電', '泥作')`,

	`INSERT INTO photos (case_id, file_name, content_type, crew_photo_item_id, link_upload, created_at)
	 SELECT i.case_id, 'photo-item-' || i.id || '.jpg', 'image/jpeg', i.id, true, i.created_at FROM crew_photo_items i WHERE i.id % 4 <> 0`,

	`UPDATE case_expenses e SET expected_pay_on = to_char(:day::date - 3 + (e.id % 14)::int, 'YYYY-MM-DD') WHERE e.paid = 0 AND e.id % 2 = 0`,

	`INSERT INTO client_needs (case_id, space, text, priority, client_note, added_by_client, status, skip_reason, needs_review, created_at)
	 SELECT c.id, (ARRAY['客廳','主臥','廚房','全室'])[i % 4 + 1], '需求 ' || i || '：收納要夠', (ARRAY['must','want','budget'])[i % 3 + 1],
	        CASE WHEN i % 6 = 0 THEN '最好靠近門口' ELSE '' END, i > 18, (ARRAY['open','planned','skipped'])[i % 3 + 1], CASE WHEN i % 3 = 2 THEN '超出預算' ELSE '' END,
	        i > 18 AND c.archived_at IS NULL, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 20) i ORDER BY c.id, i`,

	`INSERT INTO client_need_confirmations (case_id, version, lines, confirmed_at, confirmed_by)
	 SELECT n.case_id, v, json_agg(json_build_object('id', n.id, 'space', n.space, 'text', n.text, 'priority', n.priority, 'note', n.client_note,
	        'addedByClient', n.added_by_client, 'skipReason', n.skip_reason) ORDER BY n.id)::text, c.created_at, c.client_name
	 FROM client_needs n JOIN cases c ON c.id = n.case_id CROSS JOIN generate_series(1, 2) v WHERE c.archived_at IS NOT NULL OR n.id % 20 < 15
	 GROUP BY n.case_id, v, c.created_at, c.client_name`,

	`INSERT INTO case_need_lists (case_id, awaiting, changed_at) SELECT id, archived_at IS NULL, created_at FROM cases`,

	`INSERT INTO case_outlets (case_id, space, kind, quantity, height_cm, purpose, note, client_note, added_by_client, needs_review, created_at)
	 SELECT c.id, (ARRAY['客廳','主臥','廚房','次臥'])[i % 4 + 1], (ARRAY['雙插','單切開關','網路'])[i % 3 + 1], i % 3 + 1, CASE WHEN i % 5 <> 0 THEN 30 + i END, '用途 ' || i, '',
	        CASE WHEN i % 10 = 0 THEN '再高一點' ELSE '' END, i > 38, i > 38 AND c.archived_at IS NULL, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 40) i ORDER BY c.id, i`,

	`INSERT INTO case_outlet_confirmations (case_id, version, lines, confirmed_at, confirmed_by)
	 SELECT o.case_id, v, json_agg(json_build_object('id', o.id, 'space', o.space, 'kind', o.kind, 'quantity', o.quantity, 'heightCm', o.height_cm, 'purpose', o.purpose,
	        'note', o.note, 'clientNote', o.client_note, 'addedByClient', o.added_by_client) ORDER BY o.id)::text, c.created_at, c.client_name
	 FROM case_outlets o JOIN cases c ON c.id = o.case_id CROSS JOIN generate_series(1, 2) v WHERE c.archived_at IS NOT NULL OR o.id % 40 < 35
	 GROUP BY o.case_id, v, c.created_at, c.client_name`,

	`INSERT INTO case_outlet_lists (case_id, awaiting, changed_at) SELECT id, archived_at IS NULL, created_at FROM cases`,

	`INSERT INTO case_cabinets (case_id, space, name, kind, form, width_cm, depth_cm, height_cm, to_ceiling, door, board, hardware, interior, note, client_note, added_by_client, needs_review, created_at)
	 SELECT c.id, (ARRAY['玄關','客廳','主臥','廚房'])[i % 4 + 1], '櫃體 ' || i, (ARRAY['系統櫃','木作','廚具'])[i % 3 + 1], (ARRAY['高櫃','半高櫃','矮櫃','吊櫃'])[i % 4 + 1], 80 + i * 10, 40, CASE WHEN i % 4 <> 0 THEN 90 END, i % 4 = 0,
	        '霧面白門板', 'E1 V313 塑合板', '緩衝鉸鏈', '活動層板', '', CASE WHEN i % 10 = 0 THEN '想再淺一點' ELSE '' END, FALSE, i > 14 AND c.archived_at IS NULL, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 15) i ORDER BY c.id, i`,

	`UPDATE case_cabinets SET holds = (ARRAY['shoes','clothes','books','other',''])[id % 5 + 1]`,

	`INSERT INTO case_belongings (case_id, amounts, updated_at) SELECT id, '{"adultHanging":100,"adultFolded":80,"shoes":26,"books":100}', created_at FROM cases WHERE id % 2 = 0`,

	`INSERT INTO case_cabinet_confirmations (case_id, version, lines, confirmed_at, confirmed_by)
	 SELECT k.case_id, v, json_agg(json_build_object('id', k.id, 'space', k.space, 'name', k.name, 'kind', k.kind, 'form', k.form, 'widthCm', k.width_cm, 'depthCm', k.depth_cm, 'heightCm', k.height_cm, 'toCeiling', k.to_ceiling,
	        'door', k.door, 'board', k.board, 'hardware', k.hardware, 'interior', k.interior, 'note', k.note, 'clientNote', k.client_note, 'addedByClient', k.added_by_client) ORDER BY k.id)::text, c.created_at, c.client_name
	 FROM case_cabinets k JOIN cases c ON c.id = k.case_id CROSS JOIN generate_series(1, 2) v WHERE c.archived_at IS NOT NULL OR k.id % 15 < 12
	 GROUP BY k.case_id, v, c.created_at, c.client_name`,

	`INSERT INTO case_lights (case_id, space, kind, quantity, length_cm, watts, kelvin, purpose, hole, client_note, added_by_client, needs_review, created_at)
	 SELECT c.id, (ARRAY['客廳','主臥','廚房','次臥'])[i % 4 + 1], (ARRAY['嵌燈','吊燈','燈條'])[i % 3 + 1], CASE WHEN i % 3 = 2 THEN 1 ELSE i % 4 + 1 END, CASE WHEN i % 3 = 2 THEN 300 END, 9, 3000, '位置 ' || i, '',
	        CASE WHEN i % 10 = 0 THEN '想再亮一點' ELSE '' END, FALSE, i > 19 AND c.archived_at IS NULL, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 20) i ORDER BY c.id, i`,

	`INSERT INTO case_light_confirmations (case_id, version, lines, confirmed_at, confirmed_by)
	 SELECT l.case_id, v, json_agg(json_build_object('id', l.id, 'space', l.space, 'kind', l.kind, 'quantity', l.quantity, 'lengthCm', l.length_cm, 'watts', l.watts, 'kelvin', l.kelvin, 'purpose', l.purpose,
	        'model', l.model, 'hole', l.hole, 'note', l.note, 'clientNote', l.client_note, 'addedByClient', l.added_by_client) ORDER BY l.id)::text, c.created_at, c.client_name
	 FROM case_lights l JOIN cases c ON c.id = l.case_id CROSS JOIN generate_series(1, 2) v WHERE c.archived_at IS NOT NULL OR l.id % 20 < 17
	 GROUP BY l.case_id, v, c.created_at, c.client_name`,

	`INSERT INTO case_light_lists (case_id, awaiting, changed_at) SELECT id, archived_at IS NULL, created_at FROM cases`,

	`INSERT INTO case_doors (case_id, space, kind, place, quantity, width_cm, height_cm, opening, swing, finish, lock, stopper, client_note, added_by_client, needs_review, created_at)
	 SELECT c.id, (ARRAY['主臥','次臥','浴室','書房'])[i % 4 + 1], (ARRAY['房間門','浴室門','推拉門'])[i % 3 + 1], '位置 ' || i, 1, 90, 210, (ARRAY['單開','單開','推拉'])[i % 3 + 1], '往內開，鉸鏈在左', '橡木皮染色', '水平把手鎖', '地面門擋',
	        CASE WHEN i % 5 = 0 THEN '想要靜音' ELSE '' END, FALSE, i > 6 AND c.archived_at IS NULL, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 8) i ORDER BY c.id, i`,

	`INSERT INTO case_door_confirmations (case_id, version, lines, confirmed_at, confirmed_by)
	 SELECT d.case_id, v, json_agg(json_build_object('id', d.id, 'space', d.space, 'kind', d.kind, 'place', d.place, 'quantity', d.quantity, 'widthCm', d.width_cm, 'heightCm', d.height_cm, 'opening', d.opening, 'swing', d.swing,
	        'finish', d.finish, 'lock', d.lock, 'stopper', d.stopper, 'note', d.note, 'clientNote', d.client_note, 'addedByClient', d.added_by_client) ORDER BY d.id)::text, c.created_at, c.client_name
	 FROM case_doors d JOIN cases c ON c.id = d.case_id CROSS JOIN generate_series(1, 2) v WHERE c.archived_at IS NOT NULL OR d.id % 8 < 6
	 GROUP BY d.case_id, v, c.created_at, c.client_name`,

	`INSERT INTO case_door_lists (case_id, awaiting, changed_at) SELECT id, archived_at IS NULL, created_at FROM cases`,

	`INSERT INTO case_aircons (case_id, space, kind, place, quantity, cooling_w, outdoor, drain, power, also_cools, west_sun, top_floor, client_note, added_by_client, needs_review, created_at)
	 SELECT c.id, (ARRAY['主臥','次臥','客廳','書房'])[i], '壁掛式', '位置 ' || i, 1, 3600, '後陽台', '自然排水', '220V 專用迴路', '', i = 1, FALSE,
	        CASE WHEN i = 2 THEN '不要對著床吹' ELSE '' END, FALSE, i = 4 AND c.archived_at IS NULL, c.created_at
	 FROM cases c CROSS JOIN generate_series(1, 4) i ORDER BY c.id, i`,

	`INSERT INTO case_aircon_confirmations (case_id, version, lines, confirmed_at, confirmed_by)
	 SELECT d.case_id, v, json_agg(json_build_object('id', d.id, 'space', d.space, 'kind', d.kind, 'place', d.place, 'quantity', d.quantity, 'coolingW', d.cooling_w, 'outdoor', d.outdoor, 'drain', d.drain,
	        'power', d.power, 'alsoCools', d.also_cools, 'westSun', d.west_sun, 'topFloor', d.top_floor, 'note', d.note, 'clientNote', d.client_note, 'addedByClient', d.added_by_client) ORDER BY d.id)::text, c.created_at, c.client_name
	 FROM case_aircons d JOIN cases c ON c.id = d.case_id CROSS JOIN generate_series(1, 2) v WHERE c.archived_at IS NOT NULL OR d.id % 4 < 3
	 GROUP BY d.case_id, v, c.created_at, c.client_name`,

	`INSERT INTO case_aircon_lists (case_id, awaiting, changed_at) SELECT id, archived_at IS NULL, created_at FROM cases`,

	`INSERT INTO need_landings (need_id, case_id, kind, target_id, space, name, seen, created_at)
	 SELECT n.id, n.case_id, 'cabinet', b.id, b.space, b.name, json_build_array(b.space, b.name, CASE WHEN n.number % 4 = 0 THEN '寬 999 cm' ELSE b.kind END)::text, n.created_at
	 FROM (SELECT id, case_id, created_at, row_number() OVER (PARTITION BY case_id ORDER BY id) AS number FROM client_needs WHERE status = 'planned') n
	 JOIN (SELECT id, case_id, space, name, kind, row_number() OVER (PARTITION BY case_id ORDER BY id) AS number FROM case_cabinets) b ON b.case_id = n.case_id AND b.number = n.number`,

	`UPDATE case_documents SET plan_file = 'plan-' || id || '.jpg', plan_page = 1 WHERE category = 'drawing' AND version = 2`,

	`INSERT INTO plan_pins (case_id, drawing_group_id, number, kind, outlet_id, x, y, created_at, updated_at)
	 SELECT o.case_id, d.group_id, o.number, 'outlet', o.id, (o.number % 8) * 0.1 + 0.1, (o.number / 8) * 0.15 + 0.1, o.created_at, o.created_at
	 FROM (SELECT id, case_id, created_at, row_number() OVER (PARTITION BY case_id ORDER BY id) AS number FROM case_outlets) o
	 JOIN case_documents d ON d.case_id = o.case_id AND d.version = 2 AND d.title = '水電圖' WHERE o.number <= 36`,

	`INSERT INTO case_cabinet_lists (case_id, awaiting, changed_at) SELECT id, archived_at IS NULL, created_at FROM cases`,

	`INSERT INTO crew_content_views (crew_assignment_id, case_id, known, shown)
	 SELECT id, case_id, content, content FROM (
	        SELECT a.id, a.case_id, jsonb_build_object('note', a.note, 'standards', '["完成面先做保護"]'::jsonb, 'outlets', CASE WHEN a.trade = '水電' THEN
	               (SELECT jsonb_agg(jsonb_build_object('id', o.id, 'space', o.space, 'kind', o.kind, 'quantity', 1, 'heightCm', o.height_cm, 'purpose', o.purpose, 'note', o.note) ORDER BY o.id)
	                FROM case_outlets o WHERE o.case_id = a.case_id) ELSE '[]'::jsonb END)::text AS content
	        FROM crew_assignments a) seen`,

	`INSERT INTO share_links (token, case_id, kind, target_id, created_at)
	 SELECT md5(kind || '-case-' || c.id), c.id, kind, c.id, c.created_at FROM cases c CROSS JOIN unnest(ARRAY['needs','outlets','cabinets','lights','doors','aircons']) kind`,

	`UPDATE share_links SET sent_at = created_at WHERE target_id % 10 <> 0`,

	`INSERT INTO calendar_feed (id, token, created_at) VALUES (1, md5('calendar-feed'), :now)`,

	`INSERT INTO inspirations (file_name, content_type, content_hash, room, styles, note, source, favourite, source_case_id, created_at, updated_at, saved_at)
	 SELECT 'inspiration-' || n || '.jpg', 'image/jpeg', md5('inspiration-' || n), (ARRAY['living','dining','kitchen','master','second','kids','study','bath','entry','balcony','detail',''])[n % 12 + 1],
	        CASE WHEN n % 5 = 0 THEN '[]' ELSE jsonb_build_array((ARRAY['modern','nordic','japanese','cream','wabisabi','industrial','luxury'])[n % 7 + 1]) END,
	        CASE WHEN n % 4 = 0 THEN '電視牆收邊 ' || n ELSE '' END, CASE WHEN n % 3 = 0 THEN '設計雜誌 ' || n ELSE '' END, n % 40 = 0,
	        CASE WHEN n % 6 = 0 THEN (SELECT MIN(id) FROM cases) + n % 4 END, :now, :now, :now
	 FROM generate_series(1, 400) n`,

	`INSERT INTO portfolio_works (title, styles, area_ping, district, story, position, agreed_by, agreed_on, agreed_how, agreed_at, published_at, created_at, updated_at)
	 SELECT '作品 ' || n, jsonb_build_array((ARRAY['modern','nordic','japanese','cream','wabisabi','industrial','luxury'])[n % 7 + 1]), 20 + n, '台北市信義區', '保留老屋的窗，把光帶進餐廚。', n, '業主', '2026-10-01', 'line', :now, :now, :now, :now
	 FROM generate_series(1, 40) n`,

	`INSERT INTO portfolio_photos (work_id, file_name, content_type, space, is_cover, position, created_at)
	 SELECT w.id, 'portfolio-' || w.id || '-' || n || '.jpg', 'image/jpeg', (ARRAY['客廳','餐廳','廚房','主臥','客浴'])[n / 5 + 1], n = 0, n, :now
	 FROM portfolio_works w, generate_series(0, 24) n`,

	`UPDATE photos SET inspiration_id = (SELECT MIN(id) FROM inspirations) + photos.id % 400
	 WHERE id IN (SELECT photo_id FROM design_proposal_items) AND id % 3 = 0`,

	`UPDATE site_log_phrases SET created_at = :now`,

	`UPDATE share_links SET token = ` + realShareToken(`token`),

	`UPDATE crew_contacts SET statement_token = ` + realShareToken(`statement_token`) + `, schedule_token = ` + realShareToken(`schedule_token`),

	`UPDATE client_intakes SET token = ` + realShareToken(`token`),
}

func realShareToken(column string) string {
	return `rtrim(translate(encode(sha256(` + column + `::bytea), 'base64'), '+/', '-_'), '=')`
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
		":intakes", strconv.Itoa(max(cases/2, 4)),
	)
	for i, statement := range seedStatements {
		if _, err := tx.ExecContext(ctx, params.Replace(statement)); err != nil {
			return fmt.Errorf("seed statement %d: %w", i, err)
		}
	}
	return tx.Commit()
}

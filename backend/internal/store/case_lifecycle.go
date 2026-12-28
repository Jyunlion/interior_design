package store

import (
	"context"
	"fmt"
	"log/slog"
)

func (s *Store) ArchiveCase(ctx context.Context, id int64) (Case, error) {
	return s.setCaseArchived(ctx, id, `UPDATE cases SET archived_at = COALESCE(archived_at, ?) WHERE id = ? AND NOT is_sample`, s.timestamp())
}

func (s *Store) UnarchiveCase(ctx context.Context, id int64) (Case, error) {
	return s.setCaseArchived(ctx, id, `UPDATE cases SET archived_at = NULL, archive_reason = '', updated_at = ? WHERE id = ?`, s.timestamp())
}

func (s *Store) setCaseArchived(ctx context.Context, id int64, query, now string) (Case, error) {
	result, err := s.db.ExecContext(ctx, query, now, id)
	if err != nil {
		return Case{}, fmt.Errorf("archive case: %w", err)
	}
	if affected, _ := result.RowsAffected(); affected == 0 {
		return Case{}, ErrNotFound
	}
	return s.GetCase(ctx, id)
}

func caseDeleteSteps(id int64) []statement {
	return []statement{
		{`DELETE FROM line_items WHERE owner_kind = ? AND owner_id IN (SELECT id FROM quotes WHERE case_id = ?)`, []any{ownerQuote, id}},
		{`DELETE FROM line_items WHERE owner_kind = ? AND owner_id IN (SELECT id FROM change_orders WHERE case_id = ?)`, []any{ownerChangeOrder, id}},
		{`DELETE FROM share_links WHERE case_id = ?`, []any{id}},
		{`DELETE FROM crew_price_requests WHERE case_id = ?`, []any{id}},
		{`DELETE FROM line_digests WHERE case_id = ?`, []any{id}},
		{`DELETE FROM line_messages WHERE case_id = ?`, []any{id}},
		{`DELETE FROM before_after_pairs WHERE case_id = ?`, []any{id}},
		{`DELETE FROM handover_items WHERE case_id = ?`, []any{id}},
		{`DELETE FROM stop_notice_sends WHERE case_id = ?`, []any{id}},
		{`DELETE FROM stop_notice_cases WHERE case_id = ?`, []any{id}},
		{`DELETE FROM family_opinions WHERE case_id = ?`, []any{id}},
		{`DELETE FROM design_proposals WHERE case_id = ?`, []any{id}},
		{`DELETE FROM plan_pins WHERE case_id = ?`, []any{id}},
		{`DELETE FROM weekly_reports WHERE case_id = ?`, []any{id}},
		{`DELETE FROM plan_pin_holds WHERE case_id = ?`, []any{id}},
		{`DELETE FROM photo_dimensions WHERE case_id = ?`, []any{id}},
		{`DELETE FROM photos WHERE case_id = ?`, []any{id}},
		{`DELETE FROM photo_spots WHERE case_id = ?`, []any{id}},
		{`DELETE FROM punch_dispatches WHERE case_id = ?`, []any{id}},
		{`DELETE FROM punch_items WHERE case_id = ?`, []any{id}},
		{`DELETE FROM selection_take_backs WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_surfaces WHERE case_id = ?`, []any{id}},
		{`DELETE FROM material_selections WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_expenses WHERE case_id = ?`, []any{id}},
		{dropEmptyLaborReceipts, nil},
		{`DELETE FROM case_deposits WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_todos WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_appointments WHERE case_id = ?`, []any{id}},
		{`DELETE FROM design_steps WHERE case_id = ?`, []any{id}},
		{`DELETE FROM client_supplied_items WHERE case_id = ?`, []any{id}},
		{`DELETE FROM material_orders WHERE case_id = ?`, []any{id}},
		{keepFeedbackConsent, []any{id}},
		{`DELETE FROM client_feedback WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_warranty_items WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_measurements WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_finish_changes WHERE case_id = ?`, []any{id}},
		{`DELETE FROM crew_shifts WHERE case_id = ?`, []any{id}},
		{`DELETE FROM crew_moves WHERE case_id = ?`, []any{id}},
		{`DELETE FROM signatures WHERE case_id = ?`, []any{id}},
		{`DELETE FROM defect_reports WHERE case_id = ?`, []any{id}},
		{`DELETE FROM cancelled_acceptances WHERE case_id = ?`, []any{id}},
		{`DELETE FROM settlements WHERE case_id = ?`, []any{id}},
		{`DELETE FROM repair_requests WHERE case_id = ?`, []any{id}},
		{`DELETE FROM client_requests WHERE case_id = ?`, []any{id}},
		{`DELETE FROM crew_drawing_views WHERE case_id = ?`, []any{id}},
		{`DELETE FROM document_approvals WHERE document_id IN (SELECT id FROM case_documents WHERE case_id = ?)`, []any{id}},
		{`DELETE FROM case_documents WHERE case_id = ?`, []any{id}},
		{`DELETE FROM meeting_agenda_lines WHERE case_id = ?`, []any{id}},
		{`DELETE FROM first_meeting_answers WHERE case_id = ?`, []any{id}},
		{`DELETE FROM meeting_notes WHERE case_id = ?`, []any{id}},
		{`DELETE FROM crew_phone_agreements WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_keys WHERE case_id = ?`, []any{id}},
		{`DELETE FROM crew_work_orders WHERE case_id = ?`, []any{id}},
		{`DELETE FROM crew_assignments WHERE case_id = ?`, []any{id}},
		{`DELETE FROM site_logs WHERE case_id = ?`, []any{id}},
		{`DELETE FROM payment_milestones WHERE case_id = ?`, []any{id}},
		{`DELETE FROM design_agreements WHERE case_id = ?`, []any{id}},
		{`DELETE FROM construction_contracts WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_estimates WHERE case_id = ?`, []any{id}},
		{`DELETE FROM crew_content_views WHERE case_id = ?`, []any{id}},
		{`DELETE FROM client_list_asks WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_light_confirmations WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_light_lists WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_lights WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_door_confirmations WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_door_lists WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_doors WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_aircon_confirmations WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_aircon_lists WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_aircons WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_cabinet_confirmations WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_cabinet_lists WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_cabinets WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_belongings WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_outlet_confirmations WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_outlet_lists WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_outlets WHERE case_id = ?`, []any{id}},
		{`DELETE FROM client_need_confirmations WHERE case_id = ?`, []any{id}},
		{`DELETE FROM case_need_lists WHERE case_id = ?`, []any{id}},
		{`DELETE FROM client_needs WHERE case_id = ?`, []any{id}},
		{`DELETE FROM change_orders WHERE case_id = ?`, []any{id}},
		{`DELETE FROM quotes WHERE case_id = ?`, []any{id}},
		{`DELETE FROM cases WHERE id = ?`, []any{id}},
	}
}

func (s *Store) DeleteCase(ctx context.Context, id int64) error {
	var fileNames []string
	err := s.inTx(ctx, func(tx *Tx) error {
		var archived bool
		err := tx.QueryRowContext(ctx, `SELECT archived_at IS NOT NULL FROM cases WHERE id = ? FOR UPDATE`, id).Scan(&archived)
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if !archived {
			return fmt.Errorf("%w: archive the case before deleting it", ErrWrongState)
		}
		fileNames, err = deleteCaseRows(ctx, tx, id)
		return err
	})
	if err != nil {
		return err
	}
	s.deleteCaseFiles(ctx, id, fileNames)
	return nil
}

func deleteCaseRows(ctx context.Context, tx *Tx, id int64) (fileNames []string, err error) {
	if fileNames, err = casePhotoFiles(ctx, tx, id); err != nil {
		return nil, err
	}
	if err := tx.execTogether(ctx, caseDeleteSteps(id)); err != nil {
		return nil, fmt.Errorf("delete case data: %w", err)
	}
	return fileNames, nil
}

func (s *Store) deleteCaseFiles(ctx context.Context, id int64, fileNames []string) {
	for _, file := range withThumbs(fileNames) {
		if err := s.photos.Delete(ctx, file); err != nil {
			slog.Warn("delete photo file", "case", id, "file", file, "error", err)
		}
	}
}

func casePhotoFiles(ctx context.Context, tx *Tx, caseID int64) ([]string, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT file_name FROM photos WHERE case_id = ? UNION ALL SELECT file_name FROM case_documents WHERE case_id = ?
		 UNION ALL SELECT plan_file FROM case_documents WHERE case_id = ? AND plan_file <> ''`, caseID, caseID, caseID)
	if err != nil {
		return nil, fmt.Errorf("list case photos: %w", err)
	}
	defer func() { _ = rows.Close() }()
	var names []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, fmt.Errorf("scan photo: %w", err)
		}
		names = append(names, name)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate photos: %w", err)
	}
	return names, nil
}

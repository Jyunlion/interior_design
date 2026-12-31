package main

import (
	"bufio"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/Jyunlion/interior_design/backend/internal/store"
)

const usage = `用法：restore [--dry-run] <備份檔.json 或 .json.gz>

把「下載全部資料備份」的 JSON（或每日自動備份的 .json.gz）還原到 DATABASE_URL 指定的空白資料庫。
  --dry-run  只檢查不寫入；有 DATABASE_URL 時會在交易內完整試還原後復原
`

var tableLabels = map[string]string{
	"cases":                      "案件",
	"quotes":                     "報價單",
	"line_items":                 "報價／追加減項目",
	"change_orders":              "追加減單",
	"design_agreements":          "設計委託單",
	"construction_contracts":     "工程合約書",
	"case_estimates":             "概算",
	"estimate_defaults":          "概算預設金額",
	"client_needs":               "需求清單",
	"case_need_lists":            "需求清單確認狀態",
	"need_landings":              "需求接到定案的哪一項",
	"client_need_confirmations":  "需求清單確認紀錄",
	"case_cabinets":              "櫃體表",
	"case_belongings":            "家裡有多少東西",
	"case_cabinet_lists":         "櫃體表確認狀態",
	"case_cabinet_confirmations": "櫃體表確認紀錄",
	"case_lights":                "燈具表",
	"case_light_lists":           "燈具表確認狀態",
	"case_light_confirmations":   "燈具表確認紀錄",
	"case_doors":                 "室內門表",
	"case_door_lists":            "室內門表確認狀態",
	"case_door_confirmations":    "室內門表確認紀錄",
	"case_aircons":               "冷氣配置表",
	"case_aircon_lists":          "冷氣配置表確認狀態",
	"case_aircon_confirmations":  "冷氣配置表確認紀錄",
	"case_outlets":               "開關插座表",
	"case_outlet_lists":          "開關插座表確認狀態",
	"case_outlet_confirmations":  "開關插座表確認紀錄",
	"crew_content_views":         "師傅看過的施工內容",
	"payment_milestones":         "付款節點",
	"milestone_payments":         "收款紀錄",
	"deleted_milestone_payments": "已刪除的收款",
	"payment_adjustments":        "追加減入帳",
	"site_logs":                  "施工日誌",
	"photos":                     "照片紀錄",
	"case_documents":             "文件紀錄",
	"plan_pins":                  "圖面上標的位置",
	"plan_pin_holds":             "還在標的圖釘",
	"catalog_items":              "項目庫",
	"catalog_adjustments":        "批次調價紀錄",
	"studio_profile":             "工作室資料",
	"studio_logo":                "工作室標誌",
	"crew_contacts":              "師傅通訊錄",
	"crew_bank_accounts":         "師傅匯款帳號",
	"crew_payouts":               "這次要付的師傅",
	"crew_payout_expenses":       "這次要付的款項",
	"crew_pay_notices":           "付款通知紀錄",
	"labor_receipts":             "勞務報酬單",
	"labor_receipt_expenses":     "勞務報酬單的款項",
	"vendor_checks":              "材料行對帳",
	"vendor_check_lines":         "材料行對帳明細",
	"crew_assignments":           "排程",
	"share_links":                "分享連結",
	"line_messages":              "LINE 對話",
	"line_digests":               "LINE 摘要",
	"line_digest_failures":       "沒整理成功的 LINE 對話",
	"case_expenses":              "支出",
	"material_selections":        "選材",
	"selection_take_backs":       "業主收回的選材回覆",
	"family_opinions":            "家人對選材與提案的意見",
	"punch_items":                "缺失",
	"punch_dispatches":           "缺失派給師傅",
	"punch_room_checks":          "驗收看過沒問題的空間",
	"case_todos":                 "待辦",
	"case_appointments":          "業主到場行程",
	"design_steps":               "設計時程",
	"meeting_agenda_lines":       "開會前準備單",
	"meeting_notes":              "會議紀錄",
	"signatures":                 "簽名",
	"document_approvals":         "圖面確認",
	"repair_requests":            "報修",
	"defect_reports":             "業主回報要修的",
	"client_requests":            "業主需求",
	"settlements":                "結算",
	"case_warranty_items":        "分項保固",
	"case_measurements":          "丈量尺寸",
	"case_surfaces":              "面材表",
	"case_finish_changes":        "完工日異動",
	"crew_shifts":                "工班順延前的日期",
	"crew_date_sends":            "傳給師傅的日期紀錄",
	"case_deposits":              "押金",
	"crew_leftover_reports":      "師傅補做回報",
	"crew_requests":              "師傅叫料與準備事項",
	"crew_issues":                "師傅回報現場問題",
	"crew_claims":                "師傅請款",
	"crew_phone_agreements":      "和師傅電話講好的",
	"client_supplied_items":      "業主自備品",
	"material_orders":            "材料下訂",
	"before_after_pairs":         "完工前後對照",
	"photo_spots":                "同角度拍照",
	"photo_dimensions":           "照片上的尺寸",
	"client_feedback":            "業主回饋",
	"handover_items":             "交屋點交",
	"case_keys":                  "工地鑰匙",
	"case_key_moves":             "工地鑰匙交接紀錄",
	"case_key_handovers":         "約好還沒拿到的鑰匙",
	"materials":                  "材料庫",
	"material_photos":            "材料庫照片紀錄",
	"inspirations":               "靈感圖庫",
	"borrowed_samples":           "借來的樣品",
	"borrowed_sample_photos":     "借來的樣品照片紀錄",
	"first_meeting_photos":       "業主看照片的反應",
	"portfolio_works":            "作品集",
	"portfolio_photos":           "作品集照片紀錄",
	"portfolio_links":            "作品集連結",
	"quote_bundles":              "報價組合",
	"studio_photo_lists":         "隱蔽工程拍照清單",
	"studio_work_standards":      "各工種施工要求",
	"studio_take_over_checks":    "接手前要看的地方",
	"crew_take_overs":            "師傅接手前看過的紀錄",
	"studio_leave_checks":        "離開前要看的地方",
	"site_leave_checks":          "離開工地前看過的紀錄",
	"crew_photo_items":           "隱蔽工程要拍的項目",
	"studio_care_guides":         "保養須知",
	"site_log_phrases":           "日誌常用片語",
	"problem_reports":            "回報的問題",
	"pending_file_deletions":     "等著刪的檔案",
	"calendar_feed":              "行事曆訂閱",
	"backup_log":                 "備份紀錄",
}

type backupFile struct {
	Tables map[string]json.RawMessage `json:"tables"`
}

func main() {
	os.Exit(run(context.Background(), os.Args[1:], os.Getenv, os.Stdout, os.Stderr))
}

func run(ctx context.Context, args []string, getenv func(string) string, stdout, stderr io.Writer) int {
	flags := flag.NewFlagSet("restore", flag.ContinueOnError)
	flags.SetOutput(stderr)
	flags.Usage = func() { _, _ = fmt.Fprint(stderr, usage) }
	dryRun := flags.Bool("dry-run", false, "validate without writing")
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return 0
		}
		return 2
	}
	if flags.NArg() != 1 {
		flags.Usage()
		return 2
	}
	if err := restore(ctx, flags.Arg(0), getenv("DATABASE_URL"), *dryRun, stdout); err != nil {
		_, _ = fmt.Fprintln(stderr, "還原失敗："+describe(err))
		return 1
	}
	return 0
}

func restore(ctx context.Context, path, databaseURL string, dryRun bool, stdout io.Writer) error {
	backup, err := readBackup(path)
	if err != nil {
		return err
	}
	if databaseURL == "" {
		if !dryRun {
			return errMissingDatabase
		}
		counts, err := store.CountDump(backup.Tables)
		if err != nil {
			return err
		}
		printSummary(stdout, "備份檔格式正確（未連線資料庫，只檢查檔案）", counts)
		return nil
	}
	target, err := store.Open(ctx, databaseURL, nil)
	if err != nil {
		return err
	}
	defer func() { _ = target.Close() }()
	counts, err := target.RestoreTables(ctx, backup.Tables, !dryRun)
	if err != nil {
		return err
	}
	title := "還原完成"
	if dryRun {
		title = "試還原成功，資料庫未變更（--dry-run）"
	}
	printSummary(stdout, title, counts)
	return nil
}

func readBackup(path string) (backupFile, error) {
	file, err := os.Open(filepath.Clean(path))
	if err != nil {
		return backupFile{}, err
	}
	defer func() { _ = file.Close() }()
	content, err := backupReader(file)
	if err != nil {
		return backupFile{}, fmt.Errorf("%w: %w", errInvalidFile, err)
	}
	var backup backupFile
	if err := json.NewDecoder(content).Decode(&backup); err != nil {
		return backupFile{}, fmt.Errorf("%w: %w", errInvalidFile, err)
	}
	if backup.Tables == nil {
		return backupFile{}, errLegacyBackup
	}
	return backup, nil
}

func backupReader(file io.Reader) (io.Reader, error) {
	buffered := bufio.NewReader(file)
	magic, err := buffered.Peek(2)
	if err != nil || magic[0] != 0x1f || magic[1] != 0x8b {
		return buffered, nil
	}
	return gzip.NewReader(buffered)
}

var (
	errInvalidFile     = errors.New("invalid backup file")
	errLegacyBackup    = errors.New("legacy backup without tables")
	errMissingDatabase = errors.New("missing DATABASE_URL")
)

func describe(err error) string {
	switch {
	case errors.Is(err, errLegacyBackup):
		return "這是舊版備份檔（沒有 tables 區塊），無法自動還原；請用新版程式重新下載備份"
	case errors.Is(err, errInvalidFile):
		return "檔案不是正確的備份 JSON（" + err.Error() + "）"
	case errors.Is(err, store.ErrRestoreTargetNotEmpty):
		return "目標資料庫已有資料，為了安全只能還原到空白資料庫（" + err.Error() + "）"
	case errors.Is(err, store.ErrRestoreIncompatible):
		return "備份檔與這版程式的資料表不相符，請改用較新的程式（" + err.Error() + "）"
	case errors.Is(err, errMissingDatabase):
		return "請設定 DATABASE_URL 指向要還原的空白資料庫，或加上 --dry-run 只檢查檔案"
	default:
		return err.Error()
	}
}

func printSummary(stdout io.Writer, title string, counts []store.TableCount) {
	_, _ = fmt.Fprintln(stdout, title)
	files, emptyTables := 0, 0
	for _, count := range counts {
		if count.Table == "photos" || count.Table == "case_documents" || count.Table == "material_photos" || count.Table == "borrowed_sample_photos" || count.Table == "inspirations" || count.Table == "portfolio_photos" {
			files += count.Rows
		}
		if count.Rows == 0 {
			emptyTables++
			continue
		}
		label := tableLabels[count.Table]
		if label == "" {
			label = count.Table
		}
		_, _ = fmt.Fprintf(stdout, "  %s（%s）：%d 筆\n", label, count.Table, count.Rows)
	}
	if emptyTables > 0 {
		_, _ = fmt.Fprintf(stdout, "  另有 %d 個資料表沒有資料\n", emptyTables)
	}
	_, _ = fmt.Fprintf(stdout, "照片與文件檔案本身不在備份內：%d 筆紀錄指向照片儲存空間（PHOTO_BUCKET 或 DATA_DIR/uploads），請另外保留或複製這些檔案。\n", files)
	_, _ = fmt.Fprintf(stdout, "未備份的資料表：%s（登入狀態、登入失敗紀錄與自動備份紀錄，還原後重新登入即可）\n", strings.Join(store.BackupExcludedTables(), "、"))
}

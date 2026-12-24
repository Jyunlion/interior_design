package quotexlsx

import (
	"bytes"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"
)

func fixture() Document {
	return Document{
		Title:  "報價單",
		Studio: Studio{Name: "木子設計", Phone: "0912-345-678", TaxID: "12345678"},
		Fields: []Field{{"案名", "王宅"}, {"報價版本", "第 2 版"}, {"地址", "台北市"}, {"報價日期", "2026/12/19"}},
		Lines: []Line{
			{Trade: "木作", Name: "系統櫃", Spec: "E1 板", Unit: "尺", QuantityMilli: 12000, UnitPrice: 6500, Amount: 78000, Note: "含五金"},
			{Trade: "油漆", Name: "全室乳膠漆", Unit: "坪", QuantityMilli: 25500, UnitPrice: 1200, Amount: 30600},
			{Trade: "木作", Name: "天花板", Unit: "坪", QuantityMilli: 8000, UnitPrice: 4500, Amount: 36000},
			{Name: "清運", Unit: "式", QuantityMilli: 1000, UnitPrice: 8000, Amount: 8000},
		},
		Subtotal:     152600,
		Discount:     2600,
		TaxRate:      5,
		Tax:          7500,
		Total:        157500,
		Terms:        "1. 報價有效期限 30 天。\n2. 付款依合約分期辦理。",
		Installments: []Installment{{"簽約訂金", 47250}, {"完工驗收", 110250}},
	}
}

func readBack(t *testing.T, d Document) [][]string {
	t.Helper()
	var buffer bytes.Buffer
	if err := d.Write(&buffer); err != nil {
		t.Fatal(err)
	}
	file, err := excelize.OpenReader(&buffer)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = file.Close() })
	if got := file.GetSheetList(); !slices.Equal(got, []string{d.Title}) {
		t.Fatalf("sheets = %v", got)
	}
	rows, err := file.GetRows(d.Title, excelize.Options{RawCellValue: true})
	if err != nil {
		t.Fatal(err)
	}
	return rows
}

func TestFilePropertiesNameTheStudioAndTheIssueDay(t *testing.T) {
	document := fixture()
	document.IssuedAt = time.Date(2026, 12, 19, 10, 0, 0, 0, time.FixedZone("Taipei", 8*60*60))
	for name, want := range map[string]string{"木子設計": "木子設計", " ": "設計師"} {
		document.Studio.Name = name
		var buffer bytes.Buffer
		if err := document.Write(&buffer); err != nil {
			t.Fatal(err)
		}
		file, err := excelize.OpenReader(&buffer)
		if err != nil {
			t.Fatal(err)
		}
		properties, err := file.GetDocProps()
		_ = file.Close()
		if err != nil {
			t.Fatal(err)
		}
		if properties.Creator != want || properties.LastModifiedBy != want || properties.Title != "報價單" || properties.Created != "2026-12-19T02:00:00Z" || properties.Modified != properties.Created {
			t.Errorf("properties = %+v", properties)
		}
	}
}

func rowWith(rows [][]string, text string) []string {
	for _, row := range rows {
		if slices.Contains(row, text) {
			return row
		}
	}
	return nil
}

func column(row []string, index int) string {
	if index < len(row) {
		return row[index]
	}
	return ""
}

func TestWriteLaysOutHeaderSectionsAndTotals(t *testing.T) {
	rows := readBack(t, fixture())
	if rows[0][0] != "木子設計" || !strings.Contains(rows[1][0], "統一編號：12345678") || rows[2][0] != "報價單" {
		t.Fatalf("header rows = %q", rows[:3])
	}
	if row := rowWith(rows, "案名：王宅"); column(row, 5) != "報價版本：第 2 版" {
		t.Fatalf("info row = %q", row)
	}
	header := rowWith(rows, "項次")
	if !slices.Equal(header, []string{"項次", "工種", "品名", "規格", "單位", "數量", "單價", "複價", "備註"}) {
		t.Fatalf("table header = %q", header)
	}
	if row := rowWith(rows, "一、木作工程"); row == nil {
		t.Fatal("missing first section heading")
	}
	if row := rowWith(rows, "三、其他工程"); row == nil {
		t.Fatal("blank trade should fall into 其他")
	}
	cabinet := rowWith(rows, "系統櫃")
	if !slices.Equal(cabinet, []string{"1", "木作", "系統櫃", "E1 板", "尺", "12", "6500", "78000", "含五金"}) {
		t.Fatalf("item row = %q", cabinet)
	}
	if ceiling := rowWith(rows, "天花板"); column(ceiling, 0) != "2" {
		t.Fatalf("second wood item numbered %q", column(ceiling, 0))
	}
	if paint := rowWith(rows, "全室乳膠漆"); column(paint, 5) != "25.5" {
		t.Fatalf("decimal quantity = %q", column(paint, 5))
	}
	if row := rowWith(rows, "木作工程 小計"); column(row, 7) != "114000" {
		t.Fatalf("wood subtotal row = %q", row)
	}
	totals := map[string]string{"小計": "152600", "優惠折讓": "-2600", "營業稅 5%": "7500", "合計（含稅）": "157500"}
	for label, want := range totals {
		if row := rowWith(rows, label); column(row, 7) != want {
			t.Errorf("%s row = %q, want %s", label, row, want)
		}
	}
	if rowWith(rows, "1. 報價有效期限 30 天。") == nil || rowWith(rows, "備註與條款") == nil {
		t.Error("terms missing")
	}
	if row := rowWith(rows, "第 2 期　完工驗收"); column(row, 7) != "110250" {
		t.Errorf("installment row = %q", row)
	}
}

func TestWriteAddsTheSpaceColumnOnlyWhenALineHasASpace(t *testing.T) {
	d := fixture()
	d.Lines[0].Space = "主臥"
	rows := readBack(t, d)
	if header := rowWith(rows, "項次"); !slices.Equal(header, []string{"項次", "工種", "空間", "品名", "規格", "單位", "數量", "單價", "複價", "備註"}) {
		t.Fatalf("table header = %q", header)
	}
	if cabinet := rowWith(rows, "系統櫃"); !slices.Equal(cabinet, []string{"1", "木作", "主臥", "系統櫃", "E1 板", "尺", "12", "6500", "78000", "含五金"}) {
		t.Fatalf("item row = %q", cabinet)
	}
	if paint := rowWith(rows, "全室乳膠漆"); column(paint, 2) != "" || column(paint, 8) != "30600" {
		t.Fatalf("unassigned row = %q", paint)
	}
	for label, want := range map[string]string{"木作工程 小計": "114000", "小計": "152600", "合計（含稅）": "157500", "第 2 期　完工驗收": "110250"} {
		if row := rowWith(rows, label); column(row, 8) != want {
			t.Errorf("%s row = %q, want %s", label, row, want)
		}
	}
}

func TestWriteSkipsDiscountTaxTermsAndInstallmentsWhenAbsent(t *testing.T) {
	d := fixture()
	d.Discount, d.Tax, d.TaxRate, d.Total, d.Terms, d.Installments = 0, 0, 0, 152600, "", nil
	rows := readBack(t, d)
	for _, label := range []string{"優惠折讓", "營業稅 5%", "合計（含稅）", "備註與條款", "付款方式"} {
		if rowWith(rows, label) != nil {
			t.Errorf("unexpected %s row", label)
		}
	}
	if row := rowWith(rows, "合計"); column(row, 7) != "152600" {
		t.Errorf("total row = %q", row)
	}
}

func TestWriteSetsA4PortraitFitToWidth(t *testing.T) {
	var buffer bytes.Buffer
	if err := fixture().Write(&buffer); err != nil {
		t.Fatal(err)
	}
	file, err := excelize.OpenReader(&buffer)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = file.Close() }()
	layout, err := file.GetPageLayout("報價單")
	if err != nil {
		t.Fatal(err)
	}
	if *layout.Size != 9 || *layout.Orientation != "portrait" || *layout.FitToWidth != 1 || *layout.FitToHeight != 0 {
		t.Fatalf("layout size=%d orientation=%s fit=%d/%d", *layout.Size, *layout.Orientation, *layout.FitToWidth, *layout.FitToHeight)
	}
	props, err := file.GetSheetProps("報價單")
	if err != nil {
		t.Fatal(err)
	}
	if props.FitToPage == nil || !*props.FitToPage {
		t.Fatal("fit to page should be on")
	}
	style, err := file.GetCellStyle("報價單", "H9")
	if err != nil {
		t.Fatal(err)
	}
	formatted, err := file.GetCellValue("報價單", "H9")
	if err != nil || style == 0 || formatted != "78,000" {
		t.Fatalf("money cell H9 = %q (style %d, err %v)", formatted, style, err)
	}
}

func TestSectionNumber(t *testing.T) {
	cases := map[int]string{0: "一", 9: "十", 10: "十一", 19: "二十", 20: "21"}
	for index, want := range cases {
		if got := SectionNumber(index); got != want {
			t.Errorf("SectionNumber(%d) = %s, want %s", index, got, want)
		}
	}
}

func TestWriteListsTheDesignCreditApartFromTheDiscount(t *testing.T) {
	d := fixture()
	d.DesignCredit, d.Tax, d.Total = 50000, 5000, 105000
	rows := readBack(t, d)
	for label, want := range map[string]string{"小計": "152600", "優惠折讓": "-2600", "設計費折抵": "-50000", "營業稅 5%": "5000", "合計（含稅）": "105000"} {
		if row := rowWith(rows, label); column(row, 7) != want {
			t.Errorf("%s row = %q, want %s", label, row, want)
		}
	}
	if rowWith(readBack(t, fixture()), "設計費折抵") != nil {
		t.Error("a quote without a credit must not list one")
	}
}

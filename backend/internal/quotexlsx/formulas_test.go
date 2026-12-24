package quotexlsx

import (
	"archive/zip"
	"bytes"
	"io"
	"slices"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"
)

func written(t *testing.T, d Document) (*excelize.File, string) {
	t.Helper()
	var buffer bytes.Buffer
	if err := d.Write(&buffer); err != nil {
		t.Fatal(err)
	}
	archive, err := zip.NewReader(bytes.NewReader(buffer.Bytes()), int64(buffer.Len()))
	if err != nil {
		t.Fatal(err)
	}
	reader, err := archive.Open(sheetPath)
	if err != nil {
		t.Fatal(err)
	}
	xml, err := io.ReadAll(reader)
	if err != nil {
		t.Fatal(err)
	}
	file, err := excelize.OpenReader(&buffer)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = file.Close() })
	return file, string(xml)
}

func rowsWithFormulas(t *testing.T, file *excelize.File, sheet, column string) map[int]string {
	t.Helper()
	rows, err := file.GetRows(sheet)
	if err != nil {
		t.Fatal(err)
	}
	formulas := map[int]string{}
	for row := 1; row <= len(rows); row++ {
		formula, err := file.GetCellFormula(sheet, cell(column, row))
		if err != nil {
			t.Fatal(err)
		}
		if formula != "" {
			formulas[row] = formula
		}
	}
	return formulas
}

func TestFormulasFollowTheTable(t *testing.T) {
	file, xml := written(t, fixture())
	if strings.Contains(xml, `t="str"`) || !strings.Contains(xml, "</f><v>78000</v>") {
		t.Error("computed cells must keep their value as a number")
	}
	formulas := rowsWithFormulas(t, file, "報價單", "H")
	got := []string{}
	for row := range 40 {
		if formula, ok := formulas[row]; ok {
			got = append(got, cell("H", row)+"="+formula)
		}
	}
	want := []string{
		"H9=ROUND(ROUND(F9*1000,0)*G9/1000,0)",
		"H10=ROUND(ROUND(F10*1000,0)*G10/1000,0)",
		"H11=SUM(H9:H10)",
		"H13=ROUND(ROUND(F13*1000,0)*G13/1000,0)",
		"H14=SUM(H13:H13)",
		"H16=ROUND(ROUND(F16*1000,0)*G16/1000,0)",
		"H17=SUM(H16:H16)",
		"H19=H11+H14+H17",
		"H21=ROUND(SUM(H19:H20)*5/100,0)",
		"H22=SUM(H19:H21)",
	}
	if !slices.Equal(got, want) {
		t.Errorf("formulas = %q", got)
	}
}

func TestTextNeverBecomesAFormula(t *testing.T) {
	d := fixture()
	attack := `=HYPERLINK("http://evil.example","按我")`
	d.Studio.Name, d.Terms = "+木子", "- 付款\n@SUM(1)"
	d.Lines[0].Name, d.Lines[0].Spec, d.Lines[0].Note, d.Lines[0].Unit, d.Lines[0].Space = attack, "-1+1", "@SUM(1)", "=1", "+1"
	file, xml := written(t, d)
	if strings.Contains(xml, "HYPERLINK") {
		t.Fatal("text written into the sheet as a formula")
	}
	rows, err := file.GetRows("報價單")
	if err != nil {
		t.Fatal(err)
	}
	for row, cells := range rows {
		for column, text := range cells {
			if !strings.ContainsAny(firstCharacter(text), "=+-@") || strings.Trim(text, "-0123456789,.") == "" {
				continue
			}
			ref, _ := excelize.CoordinatesToCellName(column+1, row+1)
			kind, _ := file.GetCellType("報價單", ref)
			formula, _ := file.GetCellFormula("報價單", ref)
			id, _ := file.GetCellStyle("報價單", ref)
			style, err := file.GetStyle(id)
			if err != nil || kind != excelize.CellTypeSharedString || formula != "" || style.NumFmt != textFormat {
				t.Errorf("%s %q: type %v formula %q format %d (%v)", ref, text, kind, formula, style.NumFmt, err)
			}
		}
	}
	if rowWith(rows, attack) == nil || rowWith(rows, "- 付款") == nil {
		t.Error("the text must stay as typed")
	}
}

func firstCharacter(text string) string {
	return text[:min(len(text), 1)]
}

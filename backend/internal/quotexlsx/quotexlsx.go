package quotexlsx

import (
	"cmp"
	"fmt"
	"io"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"
)

type Studio struct {
	Name    string
	Phone   string
	TaxID   string
	Address string
	Logo    *Logo
}

type Logo struct {
	ContentType string
	Width       int
	Height      int
	Content     []byte
}

type Field struct {
	Label string
	Value string
}

type Line struct {
	Trade         string
	Space         string
	Name          string
	Spec          string
	Unit          string
	QuantityMilli int64
	UnitPrice     int64
	Amount        int64
	Note          string
}

type Installment struct {
	Name   string
	Amount int64
}

type Document struct {
	Title        string
	Studio       Studio
	IssuedAt     time.Time
	Fields       []Field
	Lines        []Line
	Subtotal     int64
	Discount     int64
	DesignCredit int64
	TaxRate      int
	Tax          int64
	Total        int64
	Terms        string
	TermsHeading string
	Exclusions   []string
	Installments []Installment

	InstallmentsNote string
}

type sheetColumn struct {
	title string
	width float64
}

func (d Document) usesSpaces() bool {
	return slices.ContainsFunc(d.Lines, func(line Line) bool { return line.Space != "" })
}

func columnsFor(d Document) []sheetColumn {
	columns := slices.Clone(leadingColumns)
	if d.usesSpaces() {
		columns = append(columns, spaceColumn)
	}
	return append(columns, itemColumns...)
}

type Section struct {
	Trade    string
	Lines    []Line
	Subtotal int64
}

const (
	firstColumn = "A"
	otherTrade  = "其他"
	quantityOne = 1000
	textFormat  = 49
	sheetPath   = "xl/worksheets/sheet1.xml"

	unnamedStudio = "設計師"

	ExclusionsHeading = "不含這些"

	logoRowPoints       = 42
	logoTopPixels       = 4
	logoMaxHeightPixels = 48.0
	logoMaxWidthPixels  = 240.0
	pixelsPerCharacter  = 7
	columnPaddingPixels = 5
)

var (
	logoExtensions = map[string]string{"image/png": ".png", "image/jpeg": ".jpg"}
	leadingColumns = []sheetColumn{{"項次", 6}, {"工種", 10}}
	spaceColumn    = sheetColumn{"空間", 10}
	itemColumns    = []sheetColumn{{"品名", 26}, {"規格", 20}, {"單位", 7}, {"數量", 9}, {"單價", 12}, {"複價", 13}, {"備註", 22}}
	numerals       = []string{"一", "二", "三", "四", "五", "六", "七", "八", "九", "十"}
)

func GroupByTrade(lines []Line) []Section {
	var sections []Section
	index := map[string]int{}
	for _, line := range lines {
		trade := strings.TrimSpace(line.Trade)
		if trade == "" {
			trade = otherTrade
		}
		position, ok := index[trade]
		if !ok {
			position = len(sections)
			index[trade] = position
			sections = append(sections, Section{Trade: trade})
		}
		sections[position].Lines = append(sections[position].Lines, line)
		sections[position].Subtotal += line.Amount
	}
	return sections
}

func SectionNumber(index int) string {
	n := index + 1
	switch {
	case n <= 10:
		return numerals[n-1]
	case n < 20:
		return "十" + numerals[n-11]
	case n == 20:
		return "二十"
	default:
		return strconv.Itoa(n)
	}
}

func TradeHeading(trade string) string {
	if strings.HasSuffix(trade, "工程") {
		return trade
	}
	return trade + "工程"
}

func (d Document) Write(w io.Writer) error {
	file := excelize.NewFile()
	defer func() { _ = file.Close() }()
	sheet := d.Title
	if err := file.SetSheetName("Sheet1", sheet); err != nil {
		return err
	}
	b, err := newBuilder(file, sheet, columnsFor(d))
	if err != nil {
		return err
	}
	if err := b.layout(d); err != nil {
		return err
	}
	if err := b.pageSetup(); err != nil {
		return err
	}
	if err := file.SetDocProps(d.properties()); err != nil {
		return err
	}
	return writeWithNumericResults(file, w)
}

func (d Document) properties() *excelize.DocProperties {
	author := cmp.Or(strings.TrimSpace(d.Studio.Name), unnamedStudio)
	issued := d.IssuedAt.UTC().Format(time.RFC3339)
	return &excelize.DocProperties{Title: d.Title, Creator: author, LastModifiedBy: author, Created: issued, Modified: issued}
}

type styles struct {
	studio, contact, title, info, header, text, center, decimal, money, section, sectionMoney, label, total, totalMoney, heading, wrap int
}

type builder struct {
	file      *excelize.File
	sheet     string
	columns   []sheetColumn
	label     string
	money     string
	last      string
	row       int
	headerRow int
	subtotals []string
	literal   map[int]int
	style     styles
}

func newBuilder(file *excelize.File, sheet string, columns []sheetColumn) (*builder, error) {
	b := &builder{file: file, sheet: sheet, columns: columns, literal: map[int]int{}}
	if err := b.defineStyles(); err != nil {
		return nil, err
	}
	for i, column := range columns {
		name, err := excelize.ColumnNumberToName(i + 1)
		if err != nil {
			return nil, err
		}
		if err := file.SetColWidth(sheet, name, name, column.width); err != nil {
			return nil, err
		}
		b.label, b.money, b.last = b.money, b.last, name
	}
	return b, nil
}

func (b *builder) defineStyles() error {
	thin := []excelize.Border{
		{Type: "left", Color: "999999", Style: 1},
		{Type: "right", Color: "999999", Style: 1},
		{Type: "top", Color: "999999", Style: 1},
		{Type: "bottom", Color: "999999", Style: 1},
	}
	moneyFormat := "#,##0;-#,##0"
	grey := excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{"EEEEEE"}}
	definitions := []struct {
		target *int
		style  excelize.Style
	}{
		{&b.style.studio, excelize.Style{Font: &excelize.Font{Bold: true, Size: 16}, Alignment: &excelize.Alignment{Horizontal: "center"}}},
		{&b.style.contact, excelize.Style{Alignment: &excelize.Alignment{Horizontal: "center"}}},
		{&b.style.title, excelize.Style{Font: &excelize.Font{Bold: true, Size: 14}, Alignment: &excelize.Alignment{Horizontal: "center"}}},
		{&b.style.info, excelize.Style{Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "top", WrapText: true}}},
		{&b.style.header, excelize.Style{Font: &excelize.Font{Bold: true}, Fill: grey, Border: thin, Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"}}},
		{&b.style.text, excelize.Style{Border: thin, Alignment: &excelize.Alignment{Vertical: "top", WrapText: true}}},
		{&b.style.center, excelize.Style{Border: thin, Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "top"}}},
		{&b.style.decimal, excelize.Style{Border: thin, CustomNumFmt: strPtr("#,##0.0##;-#,##0.0##"), Alignment: &excelize.Alignment{Vertical: "top"}}},
		{&b.style.money, excelize.Style{Border: thin, CustomNumFmt: &moneyFormat, Alignment: &excelize.Alignment{Vertical: "top"}}},
		{&b.style.section, excelize.Style{Font: &excelize.Font{Bold: true}, Fill: grey, Border: thin}},
		{&b.style.sectionMoney, excelize.Style{Font: &excelize.Font{Bold: true}, Fill: grey, Border: thin, CustomNumFmt: &moneyFormat}},
		{&b.style.label, excelize.Style{Alignment: &excelize.Alignment{Horizontal: "right"}}},
		{&b.style.total, excelize.Style{Font: &excelize.Font{Bold: true}, Alignment: &excelize.Alignment{Horizontal: "right"}}},
		{&b.style.totalMoney, excelize.Style{Font: &excelize.Font{Bold: true}, CustomNumFmt: &moneyFormat, Border: []excelize.Border{{Type: "top", Color: "000000", Style: 1}, {Type: "bottom", Color: "000000", Style: 6}}}},
		{&b.style.heading, excelize.Style{Font: &excelize.Font{Bold: true}}},
		{&b.style.wrap, excelize.Style{Alignment: &excelize.Alignment{Vertical: "top", WrapText: true}}},
	}
	for _, definition := range definitions {
		style := definition.style
		id, err := b.file.NewStyle(&style)
		if err != nil {
			return err
		}
		*definition.target = id
	}
	return nil
}

func strPtr(value string) *string { return &value }

func cell(column string, row int) string {
	return column + strconv.Itoa(row)
}

func (b *builder) next() int {
	b.row++
	return b.row
}

func (b *builder) merged(from, to string, row int, text string, style int) error {
	start, end := cell(from, row), cell(to, row)
	if from != to {
		if err := b.file.MergeCell(b.sheet, start, end); err != nil {
			return err
		}
	}
	if err := b.file.SetCellStr(b.sheet, start, text); err != nil {
		return err
	}
	style, err := b.textStyle(text, style)
	if err != nil {
		return err
	}
	return b.file.SetCellStyle(b.sheet, start, end, style)
}

func (b *builder) layout(d Document) error {
	steps := []func(Document) error{b.header, b.table, b.totals, b.exclusions, b.terms, b.installments, b.signature}
	for _, step := range steps {
		if err := step(d); err != nil {
			return err
		}
	}
	return nil
}

func (b *builder) logo(logo *Logo) error {
	if logo == nil {
		return nil
	}
	row := b.next()
	if err := b.file.SetRowHeight(b.sheet, row, logoRowPoints); err != nil {
		return err
	}
	scale := min(logoMaxHeightPixels/float64(logo.Height), logoMaxWidthPixels/float64(logo.Width), 1)
	sheetWidth := 0.0
	for _, column := range b.columns {
		sheetWidth += column.width*pixelsPerCharacter + columnPaddingPixels
	}
	return b.file.AddPictureFromBytes(b.sheet, cell(firstColumn, row), &excelize.Picture{
		Extension: logoExtensions[logo.ContentType],
		File:      logo.Content,
		Format: &excelize.GraphicOptions{
			AltText:     "工作室標誌",
			ScaleX:      scale,
			ScaleY:      scale,
			OffsetX:     int((sheetWidth - float64(logo.Width)*scale) / 2),
			OffsetY:     logoTopPixels,
			Positioning: "oneCell",
		},
	})
}

func (b *builder) header(d Document) error {
	if err := b.logo(d.Studio.Logo); err != nil {
		return err
	}
	if d.Studio.Name != "" {
		if err := b.merged(firstColumn, b.last, b.next(), d.Studio.Name, b.style.studio); err != nil {
			return err
		}
	}
	if contact := studioContact(d.Studio); contact != "" {
		if err := b.merged(firstColumn, b.last, b.next(), contact, b.style.contact); err != nil {
			return err
		}
	}
	if err := b.merged(firstColumn, b.last, b.next(), d.Title, b.style.title); err != nil {
		return err
	}
	for i := 0; i < len(d.Fields); i += 2 {
		row := b.next()
		if err := b.merged("A", "E", row, fieldText(d.Fields[i]), b.style.info); err != nil {
			return err
		}
		if i+1 < len(d.Fields) {
			if err := b.merged("F", b.last, row, fieldText(d.Fields[i+1]), b.style.info); err != nil {
				return err
			}
		}
	}
	b.next()
	return nil
}

func studioContact(studio Studio) string {
	var parts []string
	for _, field := range []Field{{"電話", studio.Phone}, {"統一編號", studio.TaxID}, {"地址", studio.Address}} {
		if field.Value != "" {
			parts = append(parts, field.Label+"："+field.Value)
		}
	}
	return strings.Join(parts, "　")
}

func fieldText(field Field) string {
	return field.Label + "：" + field.Value
}

func (b *builder) table(d Document) error {
	b.headerRow = b.next()
	for i, column := range b.columns {
		name, err := excelize.ColumnNumberToName(i + 1)
		if err != nil {
			return err
		}
		if err := b.file.SetCellStr(b.sheet, cell(name, b.headerRow), column.title); err != nil {
			return err
		}
	}
	if err := b.file.SetCellStyle(b.sheet, cell(firstColumn, b.headerRow), cell(b.last, b.headerRow), b.style.header); err != nil {
		return err
	}
	for index, section := range GroupByTrade(d.Lines) {
		if err := b.section(index, section); err != nil {
			return err
		}
	}
	return nil
}

func (b *builder) section(index int, section Section) error {
	heading := SectionNumber(index) + "、" + TradeHeading(section.Trade)
	if err := b.merged(firstColumn, b.last, b.next(), heading, b.style.section); err != nil {
		return err
	}
	for i, line := range section.Lines {
		if err := b.line(i+1, line); err != nil {
			return err
		}
	}
	row := b.next()
	if err := b.merged(firstColumn, b.label, row, TradeHeading(section.Trade)+" 小計", b.style.section); err != nil {
		return err
	}
	if err := b.computed(cell(b.money, row), sumFormula(b.money, row-len(section.Lines), row-1), section.Subtotal); err != nil {
		return err
	}
	b.subtotals = append(b.subtotals, cell(b.money, row))
	if err := b.file.SetCellStyle(b.sheet, cell(b.money, row), cell(b.money, row), b.style.sectionMoney); err != nil {
		return err
	}
	return b.file.SetCellStyle(b.sheet, cell(b.last, row), cell(b.last, row), b.style.section)
}

type lineCell struct {
	value any
	style int
}

func (b *builder) line(number int, line Line) error {
	row := b.next()
	quantityStyle := b.style.money
	var quantity any = line.QuantityMilli / quantityOne
	if line.QuantityMilli%quantityOne != 0 {
		quantityStyle = b.style.decimal
		quantity = float64(line.QuantityMilli) / quantityOne
	}
	cells := []lineCell{{number, b.style.center}, {line.Trade, b.style.text}}
	if slices.Contains(b.columns, spaceColumn) {
		cells = append(cells, lineCell{line.Space, b.style.text})
	}
	cells = append(cells,
		lineCell{line.Name, b.style.text},
		lineCell{line.Spec, b.style.text},
		lineCell{line.Unit, b.style.center},
		lineCell{quantity, quantityStyle},
		lineCell{line.UnitPrice, b.style.money},
		lineCell{nil, b.style.money},
		lineCell{line.Note, b.style.text},
	)
	for i, c := range cells {
		ref, err := excelize.CoordinatesToCellName(i+1, row)
		if err != nil {
			return err
		}
		style := c.style
		if text, ok := c.value.(string); ok {
			if style, err = b.textStyle(text, style); err != nil {
				return err
			}
			err = b.file.SetCellStr(b.sheet, ref, text)
		} else {
			err = b.file.SetCellValue(b.sheet, ref, c.value)
		}
		if err != nil {
			return err
		}
		if err := b.file.SetCellStyle(b.sheet, ref, ref, style); err != nil {
			return err
		}
	}
	price := cell(b.label, row)
	quantityCell, err := excelize.CoordinatesToCellName(len(b.columns)-3, row)
	if err != nil {
		return err
	}
	return b.computed(cell(b.money, row), lineAmountFormula(quantityCell, price), line.Amount)
}

type TotalRow struct {
	Label  string
	Amount int64
}

func TotalRows(d Document) []TotalRow {
	rows := []TotalRow{{"小計", d.Subtotal}}
	if d.Discount > 0 {
		rows = append(rows, TotalRow{"優惠折讓", -d.Discount})
	}
	if d.DesignCredit > 0 {
		rows = append(rows, TotalRow{"設計費折抵", -d.DesignCredit})
	}
	label := "合計"
	if d.Tax != 0 {
		rows = append(rows, TotalRow{fmt.Sprintf("營業稅 %d%%", d.TaxRate), d.Tax})
		label = "合計（含稅）"
	}
	return append(rows, TotalRow{label, d.Total})
}

func (b *builder) totalFormulas(d Document, first, count int) []string {
	formulas := make([]string, count)
	last := first + count - 1
	formulas[0] = strings.Join(b.subtotals, "+")
	if d.Tax != 0 {
		formulas[count-2] = taxFormula(sumFormula(b.money, first, last-2), d.TaxRate)
	}
	formulas[count-1] = sumFormula(b.money, first, last-1)
	return formulas
}

func (b *builder) totals(d Document) error {
	b.next()
	rows := TotalRows(d)
	formulas := b.totalFormulas(d, b.row+1, len(rows))
	for i, total := range rows {
		labelStyle, moneyStyle := b.style.label, b.style.money
		if i == len(rows)-1 {
			labelStyle, moneyStyle = b.style.total, b.style.totalMoney
		}
		row := b.next()
		if err := b.merged(firstColumn, b.label, row, total.Label, labelStyle); err != nil {
			return err
		}
		if err := b.computed(cell(b.money, row), formulas[i], total.Amount); err != nil {
			return err
		}
		if err := b.file.SetCellStyle(b.sheet, cell(b.money, row), cell(b.money, row), moneyStyle); err != nil {
			return err
		}
	}
	return nil
}

func (b *builder) exclusions(d Document) error {
	if len(d.Exclusions) == 0 {
		return nil
	}
	b.next()
	if err := b.merged(firstColumn, b.last, b.next(), ExclusionsHeading, b.style.heading); err != nil {
		return err
	}
	for i, line := range d.Exclusions {
		if err := b.merged(firstColumn, b.last, b.next(), fmt.Sprintf("%d. %s", i+1, line), b.style.wrap); err != nil {
			return err
		}
	}
	return nil
}

func (b *builder) terms(d Document) error {
	terms := strings.TrimSpace(d.Terms)
	if terms == "" {
		return nil
	}
	b.next()
	heading := d.TermsHeading
	if heading == "" {
		heading = "備註與條款"
	}
	if err := b.merged(firstColumn, b.last, b.next(), heading, b.style.heading); err != nil {
		return err
	}
	for _, line := range strings.Split(terms, "\n") {
		if err := b.merged(firstColumn, b.last, b.next(), strings.TrimRight(line, "\r"), b.style.wrap); err != nil {
			return err
		}
	}
	return nil
}

func (b *builder) installments(d Document) error {
	if len(d.Installments) == 0 {
		return nil
	}
	b.next()
	if err := b.merged(firstColumn, b.last, b.next(), "付款方式", b.style.heading); err != nil {
		return err
	}
	for i, installment := range d.Installments {
		row := b.next()
		label := fmt.Sprintf("第 %d 期　%s", i+1, installment.Name)
		if err := b.merged(firstColumn, b.label, row, label, b.style.wrap); err != nil {
			return err
		}
		if err := b.file.SetCellInt(b.sheet, cell(b.money, row), installment.Amount); err != nil {
			return err
		}
		if err := b.file.SetCellStyle(b.sheet, cell(b.money, row), cell(b.money, row), b.style.money); err != nil {
			return err
		}
	}
	if d.InstallmentsNote == "" {
		return nil
	}
	return b.merged(firstColumn, b.last, b.next(), d.InstallmentsNote, b.style.wrap)
}

func (b *builder) signature(Document) error {
	b.next()
	row := b.next()
	if err := b.merged("A", "D", row, "業主簽名：", b.style.heading); err != nil {
		return err
	}
	return b.merged("F", b.last, row, "日期：", b.style.heading)
}

func (b *builder) pageSetup() error {
	size, orientation := 9, "portrait"
	fitWidth, fitHeight := 1, 0
	fitToPage := true
	if err := b.file.SetPageLayout(b.sheet, &excelize.PageLayoutOptions{Size: &size, Orientation: &orientation, FitToWidth: &fitWidth, FitToHeight: &fitHeight}); err != nil {
		return err
	}
	if err := b.file.SetSheetProps(b.sheet, &excelize.SheetPropsOptions{FitToPage: &fitToPage}); err != nil {
		return err
	}
	return b.file.SetDefinedName(&excelize.DefinedName{
		Name:     "_xlnm.Print_Titles",
		RefersTo: fmt.Sprintf("'%s'!$%d:$%d", b.sheet, b.headerRow, b.headerRow),
		Scope:    b.sheet,
	})
}

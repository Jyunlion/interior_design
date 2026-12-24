package quotexlsx

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"regexp"
	"strings"

	"github.com/xuri/excelize/v2"
)

var computedAsText = regexp.MustCompile(`(<c [^>]*?) t="str"(><f>)`)

func lineAmountFormula(quantity, unitPrice string) string {
	return fmt.Sprintf("ROUND(ROUND(%s*1000,0)*%s/1000,0)", quantity, unitPrice)
}

func sumFormula(column string, from, to int) string {
	return fmt.Sprintf("SUM(%s:%s)", cell(column, from), cell(column, to))
}

func taxFormula(base string, percent int) string {
	return fmt.Sprintf("ROUND(%s*%d/100,0)", base, percent)
}

func (b *builder) computed(ref, formula string, amount int64) error {
	if err := b.file.SetCellInt(b.sheet, ref, amount); err != nil || formula == "" {
		return err
	}
	return b.file.SetCellFormula(b.sheet, ref, formula)
}

func looksLikeFormula(text string) bool {
	return text != "" && strings.ContainsRune("=+-@\t\r", rune(text[0]))
}

func (b *builder) textStyle(text string, style int) (int, error) {
	if !looksLikeFormula(text) {
		return style, nil
	}
	if literal, ok := b.literal[style]; ok {
		return literal, nil
	}
	definition, err := b.file.GetStyle(style)
	if err != nil {
		return 0, err
	}
	definition.NumFmt = textFormat
	literal, err := b.file.NewStyle(definition)
	if err != nil {
		return 0, err
	}
	b.literal[style] = literal
	return literal, nil
}

func writeWithNumericResults(file *excelize.File, w io.Writer) error {
	var buffer bytes.Buffer
	if err := file.Write(&buffer); err != nil {
		return err
	}
	source, err := zip.NewReader(bytes.NewReader(buffer.Bytes()), int64(buffer.Len()))
	if err != nil {
		return err
	}
	target := zip.NewWriter(w)
	for _, entry := range source.File {
		if entry.Name != sheetPath {
			if err := target.Copy(entry); err != nil {
				return err
			}
			continue
		}
		if err := copyWithNumericResults(entry, target); err != nil {
			return err
		}
	}
	return target.Close()
}

func copyWithNumericResults(entry *zip.File, target *zip.Writer) error {
	reader, err := entry.Open()
	if err != nil {
		return err
	}
	defer func() { _ = reader.Close() }()
	xml, err := io.ReadAll(reader)
	if err != nil {
		return err
	}
	part, err := target.CreateHeader(&zip.FileHeader{Name: entry.Name, Method: zip.Deflate, Modified: entry.Modified})
	if err != nil {
		return err
	}
	_, err = part.Write(computedAsText.ReplaceAll(xml, []byte("$1$2")))
	return err
}

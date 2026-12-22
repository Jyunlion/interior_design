package store

const flatInstallmentName = `replace(replace(m.name, '（', '・'), '）', '')`

const installmentLabel = `CASE
	WHEN m.kind = 'construction' AND m.name !~ '工程[款費]' THEN '工程款（' || ` + flatInstallmentName + ` || '）'
	WHEN m.kind = 'design' AND m.name !~ '設計[款費]' THEN '設計費（' || ` + flatInstallmentName + ` || '）'
	WHEN m.kind = 'advance' AND m.name !~ '代墊' THEN '代墊款（' || ` + flatInstallmentName + ` || '）'
	ELSE m.name END`

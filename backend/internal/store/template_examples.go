package store

import "slices"

func IsExampleWorkStandard(list WorkStandardList) bool {
	return isExampleLines(DefaultWorkStandards, list)
}

func IsExampleTakeOverCheck(list WorkStandardList) bool {
	return isExampleLines(DefaultTakeOverChecks, list)
}

func IsExampleLeaveCheck(list WorkStandardList) bool {
	return isExampleLines(DefaultLeaveChecks, list)
}

func isExampleLines(examples []WorkStandardList, list WorkStandardList) bool {
	return slices.ContainsFunc(examples, func(example WorkStandardList) bool {
		return example.Trade == list.Trade && slices.Equal(example.Lines, list.Lines)
	})
}

func IsExamplePhotoList(list PhotoList) bool {
	return slices.ContainsFunc(DefaultPhotoLists, func(example PhotoList) bool {
		return example.Trade == list.Trade && slices.Equal(example.Names, list.Names)
	})
}

func IsExampleCareGuide(guide CareGuide) bool {
	return slices.ContainsFunc(DefaultCareGuides, func(example CareGuide) bool {
		return example.Trade == guide.Trade && slices.Equal(example.Tips, guide.Tips)
	})
}

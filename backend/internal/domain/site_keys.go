package domain

import "regexp"

type KeyHolderKind string

const (
	KeyWithMe     KeyHolderKind = "me"
	KeyWithCrew   KeyHolderKind = "crew"
	KeyAtOffice   KeyHolderKind = "office"
	KeyInLockbox  KeyHolderKind = "lockbox"
	KeyWithClient KeyHolderKind = "client"
)

type KeyHolder struct {
	Kind KeyHolderKind `json:"kind"`
	Name string        `json:"name"`
}

type KeyMove struct {
	Quantity int
	From     KeyHolder
	To       KeyHolder
	MovedAt  string
}

type KeyHolding struct {
	Holder   KeyHolder `json:"holder"`
	Quantity int       `json:"quantity"`
	Since    string    `json:"since"`
}

type KeyKind string

const (
	KeyDoor    KeyKind = "door"
	KeyMailbox KeyKind = "mailbox"
	KeyFob     KeyKind = "fob"
	KeyCard    KeyKind = "card"
	KeyRemote  KeyKind = "remote"
	KeyOther   KeyKind = "other"
)

var keyKindNames = map[KeyKind]string{KeyDoor: "大門鑰匙", KeyMailbox: "信箱鑰匙", KeyFob: "磁扣", KeyCard: "感應卡", KeyRemote: "遙控器", KeyOther: "其他鑰匙"}

func (kind KeyKind) Name() string {
	return keyKindNames[kind]
}

type EntryNeed string

const (
	EntryNotNeeded EntryNeed = ""
	EntryDoor      EntryNeed = "door"
	EntryAccess    EntryNeed = "access"
)

func (kind KeyKind) Opens() EntryNeed {
	switch kind {
	case KeyDoor:
		return EntryDoor
	case KeyFob, KeyCard:
		return EntryAccess
	default:
		return EntryNotNeeded
	}
}

func (holder KeyHolder) Valid() bool {
	switch holder.Kind {
	case KeyWithCrew:
		return holder.Name != ""
	case KeyWithMe, KeyAtOffice, KeyInLockbox, KeyWithClient:
		return holder.Name == ""
	}
	return false
}

func (holder KeyHolder) AnyoneCanTake() bool {
	return holder.Kind == KeyAtOffice || holder.Kind == KeyInLockbox
}

func KeyHoldings(moves []KeyMove) []KeyHolding {
	holdings := []KeyHolding{}
	change := func(holder KeyHolder, quantity int, movedAt string) {
		for i := range holdings {
			if holdings[i].Holder == holder {
				holdings[i].Quantity += quantity
				if quantity > 0 {
					holdings[i].Since = movedAt
				}
				return
			}
		}
		holdings = append(holdings, KeyHolding{Holder: holder, Quantity: quantity, Since: movedAt})
	}
	for _, move := range moves {
		if move.From.Kind != "" {
			change(move.From, -move.Quantity, move.MovedAt)
		}
		if move.To.Kind != "" {
			change(move.To, move.Quantity, move.MovedAt)
		}
	}
	held := []KeyHolding{}
	for _, holding := range holdings {
		if holding.Quantity > 0 {
			held = append(held, holding)
		}
	}
	return held
}

var entrySecret = regexp.MustCompile(`密碼|密码|口令|暗號|暗号|通關語|(?i:pass\s*(?:code|word))|[0-9]{3,}\s*#`)

func TellsEntrySecret(text string) bool {
	return entrySecret.MatchString(halfWidth(text))
}

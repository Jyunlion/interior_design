package domain

import (
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const minMentionRunes = 2

var (
	spaceSpellings = strings.NewReplacer("臺", "台", "卧室", "臥", "卧房", "臥", "卧", "臥", "臥室", "臥", "臥房", "臥", "衛浴間", "浴室", "衛浴", "浴室", "浴廁", "浴室", "浴間", "浴室",
		"一樓", "1樓", "二樓", "2樓", "三樓", "3樓", "四樓", "4樓", "五樓", "5樓", "1f", "1樓", "2f", "2樓", "3f", "3樓", "4f", "4樓", "5f", "5樓")
	spaceShortNames = map[string]string{"主浴": "主臥浴室", "主衛": "主臥浴室", "主浴室": "主臥浴室", "客浴": "客浴室", "客衛": "客浴室", "客用浴室": "客浴室"}
	lastNumbers     = map[rune]string{'一': "1", '二': "2", '三': "3", '四': "4", '五': "5"}
	numberedRooms   = []string{"臥", "房", "室", "台", "廳"}

	roomWords   = []string{"廳", "臥", "房", "室", "廚", "浴", "廁", "衛", "陽台", "露台", "玄關", "走道", "走廊", "樓梯", "庭院", "車庫", "閣樓"}
	commonRooms = []string{"客餐廳", "客廳", "餐廳", "餐廚", "廚房", "主臥浴室", "主臥", "次臥", "客房", "客浴室", "小孩房", "兒童房", "長輩房", "孝親房", "書房", "更衣室", "儲藏室", "浴室", "廁所", "工作陽台",
		"前陽台", "後陽台", "陽台", "露台", "玄關", "走道", "走廊", "起居室", "和室", "樓梯", "車庫"}
	roomsInside = []string{"浴", "廁", "衛", "陽台", "更衣"}
	towards     = "看望往朝向"
)

func plainSpace(name string) string {
	plain := strings.Map(func(r rune) rune {
		switch {
		case unicode.IsSpace(r):
			return -1
		case r >= '！' && r <= '～':
			return unicode.ToLower(r - '！' + '!')
		default:
			return unicode.ToLower(r)
		}
	}, name)
	return strings.Trim(plain, "()[]「」:,.、。-")
}

func SpaceKey(name string) string {
	key := spaceSpellings.Replace(plainSpace(name))
	if short, known := spaceShortNames[key]; known {
		return short
	}
	last, size := utf8.DecodeLastRuneInString(key)
	if number, counted := lastNumbers[last]; counted {
		room := key[:len(key)-size]
		if slices.ContainsFunc(numberedRooms, func(end string) bool { return strings.HasSuffix(room, end) }) {
			return room + number
		}
	}
	return key
}

func IsWholeHome(name string) bool {
	return strings.HasPrefix(name, "全室") || strings.HasPrefix(name, "全屋")
}

func startsWithNumber(rest string) bool {
	first, _ := utf8.DecodeRuneInString(rest)
	return unicode.IsDigit(first) || lastNumbers[first] != ""
}

func namesAnotherRoom(rest string) bool {
	return startsWithNumber(rest) || slices.ContainsFunc(roomWords, func(word string) bool { return strings.Contains(rest, word) })
}

type placedSpace struct {
	key   string
	name  string
	names []string
}

type SpaceBook struct {
	spaces []placedSpace
	exact  map[string]int
	keys   map[string]int
}

const sharedKey = -1

func NewSpaceBook(measured []string) *SpaceBook {
	book := &SpaceBook{exact: map[string]int{}, keys: map[string]int{}}
	for _, room := range measured {
		plain, key := plainSpace(room), SpaceKey(room)
		if _, listed := book.exact[plain]; listed || plain == "" {
			continue
		}
		at := book.append(room, key)
		if _, taken := book.keys[key]; taken {
			book.keys[key] = sharedKey
		} else {
			book.keys[key] = at
		}
	}
	return book
}

func (b *SpaceBook) append(name, key string) int {
	name = strings.TrimSpace(name)
	b.spaces = append(b.spaces, placedSpace{key: key, name: name, names: []string{name}})
	b.exact[plainSpace(name)] = len(b.spaces) - 1
	return len(b.spaces) - 1
}

func (b *SpaceBook) Len() int {
	return len(b.spaces)
}

func (b *SpaceBook) Name(at int) string {
	return b.spaces[at].name
}

func (b *SpaceBook) Names(at int) []string {
	return b.spaces[at].names
}

func (b *SpaceBook) known(name string) (int, bool) {
	if at, listed := b.exact[plainSpace(name)]; listed {
		return at, true
	}
	at, listed := b.keys[SpaceKey(name)]
	return at, listed && at != sharedKey
}

func (b *SpaceBook) Add(name string) (int, bool) {
	plain, key := plainSpace(name), SpaceKey(name)
	if plain == "" {
		return 0, false
	}
	at, listed := b.known(name)
	if !listed {
		at = b.append(name, key)
		if _, taken := b.keys[key]; !taken {
			b.keys[key] = at
		}
		return at, true
	}
	if _, spelled := b.exact[plain]; !spelled {
		b.exact[plain] = at
		b.spaces[at].names = append(b.spaces[at].names, strings.TrimSpace(name))
	}
	return at, true
}

func (b *SpaceBook) Place(text string) (int, bool) {
	if at, found := b.Find(text); found {
		return at, true
	}
	key := SpaceKey(text)
	for _, room := range commonRooms {
		if rest, leads := strings.CutPrefix(key, room); leads {
			if rest == "" {
				return b.Add(text)
			}
			if !namesAnotherRoom(rest) {
				if at, shared := b.keys[room]; !shared || at != sharedKey {
					return b.Add(room)
				}
			}
			break
		}
	}
	if endsAsRoom(key) {
		return b.Add(text)
	}
	return 0, false
}

func endsAsRoom(key string) bool {
	room := strings.TrimRightFunc(key, unicode.IsDigit)
	return utf8.RuneCountInString(room) <= 6 && !strings.ContainsAny(room, "、/&+與和及") && slices.ContainsFunc(roomWords, func(word string) bool { return strings.HasSuffix(room, word) })
}

func (b *SpaceBook) Find(text string) (int, bool) {
	if at, listed := b.known(text); listed {
		return at, true
	}
	key := SpaceKey(text)
	if at := strings.IndexAny(key, towards); at > 0 {
		if standing, listed := b.known(key[:at]); listed {
			return standing, true
		}
		key = key[:at]
	}
	found, longest := 0, 0
	for at, space := range b.spaces {
		if rest, leads := strings.CutPrefix(key, space.key); leads && space.key != "" && b.keys[space.key] == at && len(space.key) > longest && !namesAnotherRoom(rest) {
			found, longest = at, len(space.key)
		}
	}
	return found, longest > 0
}

func (b *SpaceBook) FindShot(name string) (int, bool) {
	if at, found := b.Find(name); found {
		return at, true
	}
	return b.known(strings.TrimRightFunc(plainSpace(name), unicode.IsDigit))
}

func (b *SpaceBook) Mentioned(text string) (int, bool) {
	key := spaceSpellings.Replace(plainSpace(text))
	found, count := 0, 0
	seen := map[int]bool{}
	for key != "" {
		at, length := b.longestAt(key)
		if length == 0 {
			_, size := utf8.DecodeRuneInString(key)
			key = key[size:]
			continue
		}
		key = key[length:]
		if !seen[at] {
			seen[at], found, count = true, at, count+1
		}
	}
	return found, count == 1 && found != sharedKey
}

func (b *SpaceBook) longestAt(text string) (int, int) {
	found, longest := 0, 0
	for _, room := range commonRooms {
		if strings.HasPrefix(text, room) && len(room) > longest {
			found, longest = sharedKey, len(room)
		}
	}
	for at, space := range b.spaces {
		if utf8.RuneCountInString(space.key) >= minMentionRunes && strings.HasPrefix(text, space.key) && len(space.key) >= longest {
			found, longest = at, len(space.key)
		}
	}
	if longest > 0 && startsAnotherRoom(text[longest:]) {
		found = sharedKey
	}
	return found, longest
}

func startsAnotherRoom(rest string) bool {
	return startsWithNumber(rest) || slices.ContainsFunc(roomsInside, func(word string) bool { return strings.HasPrefix(rest, word) })
}

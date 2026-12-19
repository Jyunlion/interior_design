package ical

import (
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	maxLineOctets = 75
	utcLayout     = "20060102T150405Z"
)

type Event struct {
	UID         string
	Summary     string
	Description string
	Location    string
	StartsOn    time.Time
	EndsOn      time.Time
	StartsAt    time.Time
	Duration    time.Duration
	Busy        bool
	SkipDays    []time.Time
}

type Calendar struct {
	Name     string
	TimeZone string
	Stamp    time.Time
	Events   []Event
	Download bool
}

func (c Calendar) Encode() string {
	var b strings.Builder
	writeLine(&b, "BEGIN:VCALENDAR")
	writeLine(&b, "VERSION:2.0")
	writeLine(&b, "PRODID:-//interior-design//calendar feed//ZH-TW")
	writeLine(&b, "CALSCALE:GREGORIAN")
	writeLine(&b, "METHOD:PUBLISH")
	if !c.Download {
		writeLine(&b, "X-WR-CALNAME:"+EscapeText(c.Name))
		writeLine(&b, "X-WR-TIMEZONE:"+c.TimeZone)
		writeLine(&b, "REFRESH-INTERVAL;VALUE=DURATION:PT1H")
		writeLine(&b, "X-PUBLISHED-TTL:PT1H")
	}
	stamp := c.Stamp.UTC().Format(utcLayout)
	for _, event := range c.Events {
		writeEvent(&b, event, stamp)
	}
	writeLine(&b, "END:VCALENDAR")
	return b.String()
}

func writeEvent(b *strings.Builder, event Event, stamp string) {
	if event.EndsOn.Before(event.StartsOn) {
		event.EndsOn = event.StartsOn
	}
	for index, part := range splitAroundSkipDays(event) {
		part.UID = partUID(event.UID, index)
		writeEventPart(b, part, stamp)
	}
}

func splitAroundSkipDays(event Event) []Event {
	if !event.StartsAt.IsZero() || len(event.SkipDays) == 0 {
		return []Event{event}
	}
	skipped := map[string]bool{}
	for _, day := range event.SkipDays {
		skipped[day.Format("20060102")] = true
	}
	parts := []Event{}
	var current *Event
	for day := event.StartsOn; !day.After(event.EndsOn); day = day.AddDate(0, 0, 1) {
		if skipped[day.Format("20060102")] {
			current = nil
			continue
		}
		if current == nil {
			parts = append(parts, event)
			current = &parts[len(parts)-1]
			current.StartsOn = day
		}
		current.EndsOn = day
	}
	if len(parts) == 0 {
		return []Event{event}
	}
	return parts
}

func partUID(uid string, index int) string {
	if index == 0 {
		return uid
	}
	suffix := "-part" + strconv.Itoa(index+1)
	local, domain, found := strings.Cut(uid, "@")
	if !found {
		return uid + suffix
	}
	return local + suffix + "@" + domain
}

func writeEventPart(b *strings.Builder, event Event, stamp string) {
	endsOn := event.EndsOn
	writeLine(b, "BEGIN:VEVENT")
	writeLine(b, "UID:"+event.UID)
	writeLine(b, "DTSTAMP:"+stamp)
	if event.StartsAt.IsZero() {
		writeLine(b, "DTSTART;VALUE=DATE:"+event.StartsOn.Format("20060102"))
		writeLine(b, "DTEND;VALUE=DATE:"+endsOn.AddDate(0, 0, 1).Format("20060102"))
	} else {
		writeLine(b, "DTSTART:"+event.StartsAt.UTC().Format(utcLayout))
		writeLine(b, "DTEND:"+event.StartsAt.Add(event.Duration).UTC().Format(utcLayout))
	}
	writeLine(b, "SUMMARY:"+EscapeText(event.Summary))
	if event.Location != "" {
		writeLine(b, "LOCATION:"+EscapeText(event.Location))
	}
	if event.Description != "" {
		writeLine(b, "DESCRIPTION:"+EscapeText(event.Description))
	}
	if event.Busy {
		writeLine(b, "TRANSP:OPAQUE")
	} else {
		writeLine(b, "TRANSP:TRANSPARENT")
	}
	writeLine(b, "END:VEVENT")
}

func EscapeText(value string) string {
	value = strings.ReplaceAll(value, "\r\n", "\n")
	value = strings.ReplaceAll(value, "\r", "\n")
	replacer := strings.NewReplacer(`\`, `\\`, ";", `\;`, ",", `\,`, "\n", `\n`)
	return replacer.Replace(value)
}

func writeLine(b *strings.Builder, line string) {
	b.WriteString(Fold(line))
	b.WriteString("\r\n")
}

func Fold(line string) string {
	if len(line) <= maxLineOctets {
		return line
	}
	var b strings.Builder
	limit := maxLineOctets
	width := 0
	for _, r := range line {
		size := utf8.RuneLen(r)
		if width+size > limit {
			b.WriteString("\r\n ")
			limit = maxLineOctets - 1
			width = 0
		}
		b.WriteRune(r)
		width += size
	}
	return b.String()
}

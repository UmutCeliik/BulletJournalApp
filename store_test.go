package main

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func mk(t *testing.T, day string) *Store {
	s := &Store{Dir: t.TempDir()}
	at(s, day)
	return s
}
func at(s *Store, day string) {
	d, _ := time.ParseInLocation("2006-01-02 15:04", day, time.Local)
	s.Now = func() time.Time { return d }
}
func add(t *testing.T, s *Store, typ, text, log string) string {
	t.Helper()
	r, err := s.do(Op{Op: "add", Type: &typ, Text: &text, Log: log})
	if err != nil {
		t.Fatal(err)
	}
	return r.ID
}
func set(t *testing.T, s *Store, id, st string) {
	t.Helper()
	if _, err := s.do(Op{Op: "set", ID: id, Status: &st}); err != nil {
		t.Fatal(err)
	}
}
func page(t *testing.T, s *Store, log string) string {
	t.Helper()
	db, _ := s.load()
	var o []string
	for _, r := range db.sorted() {
		if r.Kind == "entry" && !r.Deleted && r.Log == log {
			o = append(o, r.Text+"="+r.Status)
		}
	}
	return strings.Join(o, ",")
}
func eq(t *testing.T, got, want string) {
	t.Helper()
	if got != want {
		t.Fatalf("got %q want %q", got, want)
	}
}
func pair(t *testing.T, day string) (*Store, *Store) {
	a, b, d := mk(t, day), mk(t, day), t.TempDir()
	for _, s := range []*Store{a, b} {
		if err := s.connectDrive(d); err != nil {
			t.Fatal(err)
		}
	}
	return a, b
}
func syncAll(t *testing.T, ss ...*Store) {
	t.Helper()
	for i := 0; i < 2; i++ {
		for _, s := range ss {
			if err := s.sync(); err != nil {
				t.Fatal(err)
			}
		}
	}
}

func TestParseQuick(t *testing.T) {
	for in, want := range map[string]string{"süt al": "süt al|task|false", "* fatura öde": "fatura öde|task|true", "o diş 14:00": "diş 14:00|event|false",
		"- fikir": "fikir|note|false", "* o maç": "maç|event|true", "o": "o|task|false", "- ": "-|task|false", "ok tamam": "ok tamam|task|false"} {
		x, ty, p := parseQuick(in)
		eq(t, fmt.Sprintf("%s|%s|%v", x, ty, p), want)
	}
}

func TestDailyCarry(t *testing.T) {
	s := mk(t, "2026-12-22 10:00")
	add(t, s, "task", "a", "day:2026-12-22")
	set(t, s, add(t, s, "task", "b", "day:2026-12-22"), "done")
	add(t, s, "note", "n", "day:2026-12-22")
	add(t, s, "event", "e", "day:2026-12-22")
	at(s, "2026-12-23 00:01")
	s.sync()
	s.sync()
	eq(t, page(t, s, "day:2026-12-22"), "a=migrated,b=done,n=open,e=open")
	eq(t, page(t, s, "day:2026-12-23"), "a=open")
	at(s, "2026-12-28 09:00") // günlerce kapalı kaldı
	s.sync()
	eq(t, page(t, s, "day:2026-12-28"), "a=open")
	eq(t, page(t, s, "day:2026-12-25"), "")
}

func TestReopenOldTask(t *testing.T) {
	s := mk(t, "2026-12-22 10:00")
	id := add(t, s, "task", "a", "day:2026-12-22")
	set(t, s, id, "done")
	at(s, "2026-12-23 09:00")
	set(t, s, id, "open")
	eq(t, page(t, s, "day:2026-12-23"), "a=open")
}

func TestCarryOff(t *testing.T) {
	s := mk(t, "2026-12-22 10:00")
	add(t, s, "task", "a", "day:2026-12-22")
	s.do(Op{Op: "autoCarry", On: false})
	at(s, "2026-12-23 10:00")
	s.sync()
	eq(t, page(t, s, "day:2026-12-22"), "a=open")
}

func TestMonthAndFuture(t *testing.T) {
	s := mk(t, "2026-12-22 10:00")
	add(t, s, "task", "m", "month:2026-12")
	add(t, s, "task", "f", "future:2027-01")
	add(t, s, "event", "e", "future:2027-01")
	at(s, "2027-01-01 08:00")
	s.sync()
	eq(t, page(t, s, "month:2027-01"), "m=open,f=open,e=open")
	eq(t, page(t, s, "future:2027-01"), "f=migrated,e=migrated")
}

func TestMove(t *testing.T) {
	s := mk(t, "2026-12-22 10:00")
	id := add(t, s, "task", "a", "day:2026-12-22")
	if _, err := s.do(Op{Op: "move", ID: id, Log: "future:2027-03"}); err != nil {
		t.Fatal(err)
	}
	eq(t, page(t, s, "day:2026-12-22"), "a=scheduled")
	eq(t, page(t, s, "future:2027-03"), "a=open")
	if _, err := s.do(Op{Op: "move", ID: id, Log: "day:2026-12-23"}); err == nil {
		t.Fatal("taşınmış kayıt yeniden taşınmamalı")
	}
}

func TestTwoComputers(t *testing.T) {
	a, b := pair(t, "2026-12-22 10:00")
	x := add(t, a, "task", "x", "day:2026-12-22")
	at(b, "2026-12-22 10:01")
	add(t, b, "task", "y", "day:2026-12-22")
	syncAll(t, a, b)
	eq(t, page(t, b, "day:2026-12-22"), page(t, a, "day:2026-12-22"))
	// A akşam bitiriyor; B bunu görmeden ertesi güne geçip işi taşıyor.
	at(a, "2026-12-22 23:00")
	set(t, a, x, "done")
	at(b, "2026-12-23 09:00")
	b.update(nil)
	eq(t, page(t, b, "day:2026-12-23"), "x=open,y=open")
	at(a, "2026-12-23 09:05")
	syncAll(t, a, b)
	for _, s := range []*Store{a, b} {
		eq(t, page(t, s, "day:2026-12-22"), "x=done,y=migrated")
		eq(t, page(t, s, "day:2026-12-23"), "y=open")
	}
}

func TestStaleComputerDoesNotReopen(t *testing.T) {
	a, b := pair(t, "2026-12-22 10:00")
	add(t, a, "task", "x", "day:2026-12-22")
	syncAll(t, a, b)
	at(a, "2026-12-23 09:00")
	a.update(nil)
	db, _ := a.load()
	for _, r := range db {
		if r.Log == "day:2026-12-23" {
			set(t, a, r.ID, "done")
		}
	}
	at(b, "2026-12-24 09:00")
	b.update(nil)
	at(a, "2026-12-24 09:00")
	syncAll(t, a, b)
	for _, s := range []*Store{a, b} {
		eq(t, page(t, s, "day:2026-12-23"), "x=done")
		eq(t, page(t, s, "day:2026-12-24"), "")
	}
}

func TestDriveMissingAndCorrupt(t *testing.T) {
	a, b := pair(t, "2026-12-22 10:00")
	add(t, a, "task", "x", "day:2026-12-22")
	syncAll(t, a, b)
	a.backup()
	d := a.config().DriveDir
	os.WriteFile(filepath.Join(d, "cihaz-yarim.json"), []byte(`[{"id":`), 0o600)
	if err := a.sync(); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(a.path("journal.json"), []byte("bozuk"), 0o600)
	a.sync()
	eq(t, page(t, a, "day:2026-12-22"), "x=open")
	os.RemoveAll(d)
	if a.sync() == nil {
		t.Fatal("hata bekleniyordu")
	}
	add(t, a, "task", "z", "day:2026-12-22")
	eq(t, page(t, a, "day:2026-12-22"), "x=open,z=open")
}

func TestMCP(t *testing.T) {
	s := mk(t, "2026-12-22 10:00")
	in := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}
{"jsonrpc":"2.0","method":"notifications/initialized"}
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"koleksiyonlar","arguments":{"yeni_ad":"Kitaplar"}}}
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"kayit_ekle","arguments":{"metin":"Dune","sayfa":"koleksiyon:kitaplar","tur":"not"}}}
{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"kayit_ekle","arguments":{"metin":"İlacı al","onemli":true}}}
{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"ara","arguments":{"metin":"ilacı"}}}
{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"aliskanlik_isaretle","arguments":{"ad":"Su"}}}
{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"kayit_ekle","arguments":{"metin":"z","sayfa":"koleksiyon:yok"}}}
`
	var out bytes.Buffer
	serveMCP(s, strings.NewReader(in), &out)
	lines := strings.Split(strings.TrimSpace(out.String()), "\n")
	if len(lines) != 8 {
		t.Fatal(len(lines), out.String())
	}
	if !strings.Contains(lines[5], "İlacı al") || !strings.Contains(lines[7], "isError") {
		t.Fatal(out.String())
	}
	eq(t, page(t, s, "day:2026-12-22"), "İlacı al=open")
}

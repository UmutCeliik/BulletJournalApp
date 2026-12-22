package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// Record defterdeki her şeydir: kayıt, koleksiyon, alışkanlık, işaret, ayar.
// Cihazlar arası birleştirme kayıt bazında yapılır: Updated değeri büyük olan kazanır.
type Record struct {
	ID       string `json:"id"`
	Kind     string `json:"kind"` // entry | collection | habit | mark | setting
	Updated  int64  `json:"updated"`
	Deleted  bool   `json:"deleted,omitempty"`
	Order    int64  `json:"order,omitempty"`
	Text     string `json:"text,omitempty"`
	Type     string `json:"type,omitempty"`   // task | event | note
	Status   string `json:"status,omitempty"` // open | done | migrated | scheduled | cancelled
	Priority bool   `json:"priority,omitempty"`
	Log      string `json:"log,omitempty"` // day:2026-12-22 | month:2026-12 | future:2027-03 | col:<id>
	From     string `json:"from,omitempty"`
	To       string `json:"to,omitempty"`
	Root     string `json:"root,omitempty"`
	Carry    int    `json:"carry,omitempty"`
	Auto     bool   `json:"auto,omitempty"` // otomatik taşındı ve henüz elle dokunulmadı
	On       bool   `json:"on,omitempty"`
}

type DB map[string]*Record

type Config struct {
	DeviceID string `json:"deviceId"`
	DriveDir string `json:"driveDir,omitempty"`
	Stay     bool   `json:"stay,omitempty"` // pencere kapansa da hızlı ekleme için açık kal
}

type Store struct {
	Dir string
	Now func() time.Time
}

func newStore() (*Store, error) {
	dir := os.Getenv("BUJO_DIR")
	if dir == "" {
		base, err := os.UserConfigDir()
		if err != nil {
			return nil, err
		}
		dir = filepath.Join(base, "BulletJournal")
	}
	return &Store{Dir: dir, Now: time.Now}, os.MkdirAll(dir, 0o700)
}

func newID() string {
	b := make([]byte, 8)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func (s *Store) path(n string) string { return filepath.Join(s.Dir, n) }
func (s *Store) today() string        { return s.Now().Format("2006-01-02") }

func writeAtomic(path string, data []byte) error {
	tmp := path + "." + newID() + ".tmp"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	// Windows'ta dosyayı o an okuyan biri varsa yeniden adlandırma geçici olarak reddedilir.
	for i := 0; err == nil && i < 20; i++ {
		if e := os.Rename(tmp, path); e == nil {
			return nil
		} else if i == 19 {
			err = e
		}
		time.Sleep(50 * time.Millisecond)
	}
	os.Remove(tmp)
	return err
}

// lock uygulama ile Claude Code sürecinin aynı anda yazmasını önler.
func (s *Store) lock() (func(), error) {
	p := s.path("lock")
	for deadline := time.Now().Add(20 * time.Second); time.Now().Before(deadline); time.Sleep(20 * time.Millisecond) {
		f, err := os.OpenFile(p, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
		if err == nil {
			f.Close()
			return func() { os.Remove(p) }, nil
		}
		if st, e := os.Stat(p); e == nil && time.Since(st.ModTime()) > 15*time.Second {
			os.Remove(p)
		}
	}
	return nil, errors.New("defter dosyası kilitli, biraz sonra tekrar dene")
}

func (s *Store) config() Config {
	var c Config
	if b, err := os.ReadFile(s.path("config.json")); err == nil {
		json.Unmarshal(b, &c)
	}
	if c.DeviceID == "" {
		c.DeviceID = newID()
		s.saveConfig(c)
	}
	return c
}

func (s *Store) saveConfig(c Config) error {
	b, _ := json.MarshalIndent(c, "", "  ")
	return writeAtomic(s.path("config.json"), b)
}

func decode(b []byte) (DB, error) {
	var list []*Record
	if err := json.Unmarshal(b, &list); err != nil {
		return nil, err
	}
	db := DB{}
	for _, r := range list {
		if r != nil && r.ID != "" {
			db[r.ID] = r
		}
	}
	return db, nil
}

func encode(db DB) []byte {
	list := make([]*Record, 0, len(db))
	for _, r := range db {
		list = append(list, r)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].ID < list[j].ID })
	b, _ := json.MarshalIndent(list, "", " ")
	return b
}

func (s *Store) load() (DB, error) {
	p := s.path("journal.json")
	b, err := os.ReadFile(p)
	if os.IsNotExist(err) {
		return DB{}, nil
	}
	if err != nil {
		return nil, err
	}
	db, err := decode(b)
	if err == nil {
		return db, nil
	}
	// Bozuk dosyayı sakla, en yeni sağlam yedeğe dön.
	os.Rename(p, p+".bozuk-"+s.Now().Format("20060102-150405"))
	names, _ := filepath.Glob(s.path(filepath.Join("yedekler", "*.json")))
	sort.Sort(sort.Reverse(sort.StringSlice(names)))
	for _, n := range names {
		if b, e := os.ReadFile(n); e == nil {
			if db, e := decode(b); e == nil {
				return db, writeAtomic(p, b)
			}
		}
	}
	return DB{}, nil
}

// update: kilitle, oku, değiştir, yaz.
func (s *Store) update(fn func(DB) error) error {
	unlock, err := s.lock()
	if err != nil {
		return err
	}
	defer unlock()
	db, err := s.load()
	if err != nil {
		return err
	}
	before := string(encode(db))
	s.rollover(db)
	if fn != nil {
		if err := fn(db); err != nil {
			return err
		}
		reconcile(db)
		s.rollover(db)
	}
	after := encode(db)
	if string(after) == before {
		return nil
	}
	return writeAtomic(s.path("journal.json"), after)
}

func newer(a, b *Record) bool {
	if a.Updated != b.Updated {
		return a.Updated > b.Updated
	}
	x, _ := json.Marshal(a)
	y, _ := json.Marshal(b)
	return string(x) > string(y)
}

func merge(dst, src DB) {
	for id, r := range src {
		if old, ok := dst[id]; !ok || newer(r, old) {
			c := *r
			dst[id] = &c
		}
	}
}

func (r *Record) root() string {
	if r.Root != "" {
		return r.Root
	}
	return r.ID
}

func (db DB) sorted() []*Record {
	l := make([]*Record, 0, len(db))
	for _, r := range db {
		l = append(l, r)
	}
	sort.Slice(l, func(i, j int) bool {
		if l[i].Order != l[j].Order {
			return l[i].Order < l[j].Order
		}
		return l[i].ID < l[j].ID
	})
	return l
}

func (db DB) autoCarry() bool {
	r := db["set:autoCarry"]
	return r == nil || r.On
}

// carry bir kaydı klasik yöntemle taşır: eskisi ">" olur, yenisi hedef sayfaya yazılır.
// Kimlik kök+hedef olduğundan iki bilgisayar aynı işi taşısa bile tek kopya oluşur.
func (s *Store) carry(db DB, r *Record, log string) {
	id := r.root() + "@" + log[strings.Index(log, ":")+1:]
	if strings.HasPrefix(log, "month:") {
		id += "m"
	}
	if id == r.ID {
		return
	}
	c := db[id]
	if c == nil {
		stamp := int64(0)
		if t, err := time.ParseInLocation("2006-01-02", (log[strings.Index(log, ":")+1:] + "-01")[:10], time.Local); err == nil {
			stamp = t.UnixMilli() // düşük damga: elle yapılan her değişiklik bunu yener
		}
		db[id] = &Record{ID: id, Kind: "entry", Updated: stamp, Order: r.Order, Text: r.Text, Type: r.Type, Status: "open",
			Priority: r.Priority, Log: log, From: r.ID, Root: r.root(), Carry: r.Carry + 1, Auto: true}
	} else if c.Deleted || c.Status == "done" || c.Status == "cancelled" {
		c.Deleted, c.Status, c.Text, c.Auto = false, "open", r.Text, false
		s.touch(c)
	}
	r.Status, r.To = "migrated", id
	r.Updated++
}

func (s *Store) rollover(db DB) {
	if !db.autoCarry() {
		return
	}
	today := s.today()
	month := today[:7]
	for _, r := range db.sorted() {
		if r.Kind != "entry" || r.Deleted || r.Status != "open" {
			continue
		}
		where, key, _ := strings.Cut(r.Log, ":")
		switch {
		case where == "day" && key < today && r.Type == "task":
			s.carry(db, r, "day:"+today)
		case where == "month" && key < month && r.Type == "task":
			s.carry(db, r, "month:"+month)
		case where == "future" && key <= month:
			if r.Type == "task" {
				s.carry(db, r, "month:"+month)
			} else {
				s.carry(db, r, "month:"+key)
			}
		}
	}
}

// reconcile: başka bilgisayarda çoktan bitirilmiş bir işin burada otomatik oluşmuş kopyasını kaldırır.
func reconcile(db DB) {
	closed := map[string]bool{}
	for _, r := range db {
		if r.Kind == "entry" && !r.Deleted && !r.Auto && (r.Status == "done" || r.Status == "cancelled") {
			closed[r.root()] = true
		}
	}
	for _, r := range db {
		if r.Kind == "entry" && r.Auto && !r.Deleted && r.Status == "open" && closed[r.root()] {
			r.Deleted = true
			r.Updated++
		}
	}
}

func (s *Store) touch(r *Record) {
	r.Updated = max(s.Now().UnixMilli(), r.Updated+1)
}

// Op hem arayüzün hem Claude Code araçlarının kullandığı tek değişiklik biçimidir.
type Op struct {
	Op       string  `json:"op"`
	ID       string  `json:"id"`
	Type     *string `json:"type"`
	Text     *string `json:"text"`
	Status   *string `json:"status"`
	Priority *bool   `json:"priority"`
	Log      string  `json:"log"`
	Date     string  `json:"date"`
	On       bool    `json:"on"`
}

func oneOf(v string, opts ...string) bool {
	for _, o := range opts {
		if v == o {
			return true
		}
	}
	return false
}

func validLog(db DB, log string) error {
	k, v, _ := strings.Cut(log, ":")
	layout := map[string]string{"day": "2006-01-02", "month": "2006-01", "future": "2006-01"}[k]
	if layout != "" {
		if _, err := time.Parse(layout, v); err == nil {
			return nil
		}
	}
	if c := db[v]; k == "col" && c != nil && c.Kind == "collection" && !c.Deleted {
		return nil
	}
	return fmt.Errorf("geçersiz sayfa: %q", log)
}

func (s *Store) apply(db DB, o Op) (*Record, error) {
	now := s.Now().UnixMilli()
	text := ""
	if o.Text != nil {
		text = strings.TrimSpace(*o.Text)
	}
	get := func(kind string) (*Record, error) {
		r := db[o.ID]
		if r == nil || r.Kind != kind {
			return nil, fmt.Errorf("kayıt bulunamadı: %q", o.ID)
		}
		return r, nil
	}
	put := func(r *Record) (*Record, error) {
		// Aynı milisaniyede eklenenler yazıldıkları sırada kalsın.
		for _, x := range db {
			if x.Kind == r.Kind && x.Order >= r.Order {
				r.Order = x.Order + 1
			}
		}
		db[r.ID] = r
		return r, nil
	}
	switch o.Op {
	case "add":
		typ := "task"
		if o.Type != nil {
			typ = *o.Type
		}
		if !oneOf(typ, "task", "event", "note") {
			return nil, fmt.Errorf("geçersiz tür: %q", typ)
		}
		if text == "" {
			return nil, errors.New("metin boş olamaz")
		}
		if err := validLog(db, o.Log); err != nil {
			return nil, err
		}
		return put(&Record{ID: newID(), Kind: "entry", Updated: now, Order: now, Text: text, Type: typ, Status: "open",
			Priority: o.Priority != nil && *o.Priority, Log: o.Log})
	case "set":
		r, err := get("entry")
		if err != nil {
			return nil, err
		}
		if o.Text != nil && text == "" {
			return nil, errors.New("metin boş olamaz")
		}
		if o.Status != nil && !oneOf(*o.Status, "open", "done", "cancelled") {
			return nil, fmt.Errorf("geçersiz durum: %q", *o.Status)
		}
		if o.Type != nil && !oneOf(*o.Type, "task", "event", "note") {
			return nil, fmt.Errorf("geçersiz tür: %q", *o.Type)
		}
		if o.Status != nil && oneOf(r.Status, "migrated", "scheduled") {
			return nil, errors.New("bu kayıt taşınmış; yeni sayfasındaki kopyasını değiştir")
		}
		if o.Text != nil {
			r.Text = text
		}
		if o.Status != nil {
			r.Status = *o.Status
		}
		if o.Type != nil {
			r.Type = *o.Type
		}
		if o.Priority != nil {
			r.Priority = *o.Priority
		}
		r.Auto = false
		s.touch(r)
		return r, nil
	case "move":
		r, err := get("entry")
		if err != nil {
			return nil, err
		}
		if err := validLog(db, o.Log); err != nil {
			return nil, err
		}
		if r.Deleted || r.Status != "open" {
			return nil, errors.New("yalnızca açık kayıtlar taşınabilir")
		}
		if r.Log == o.Log {
			return r, nil
		}
		k, v, _ := strings.Cut(o.Log, ":")
		c := &Record{ID: newID(), Kind: "entry", Updated: now, Order: now, Text: r.Text, Type: r.Type, Status: "open",
			Priority: r.Priority, Log: o.Log, From: r.ID, Carry: r.Carry + 1}
		r.Status = "migrated"
		if k == "future" || k == "month" && v > s.today()[:7] {
			r.Status = "scheduled"
		}
		r.To, r.Auto = c.ID, false
		s.touch(r)
		return put(c)
	case "delete", "restore":
		r := db[o.ID]
		if r == nil {
			return nil, errors.New("kayıt bulunamadı")
		}
		r.Deleted, r.Auto = o.Op == "delete", false
		s.touch(r)
		return r, nil
	case "addCollection", "addHabit":
		if text == "" {
			return nil, errors.New("ad boş olamaz")
		}
		kind := "collection"
		if o.Op == "addHabit" {
			kind = "habit"
		}
		return put(&Record{ID: newID(), Kind: kind, Updated: now, Order: now, Text: text})
	case "rename":
		r := db[o.ID]
		if r == nil || !oneOf(r.Kind, "collection", "habit") || text == "" {
			return nil, errors.New("ad değiştirilemedi")
		}
		r.Text = text
		s.touch(r)
		return r, nil
	case "mark":
		if _, err := get("habit"); err != nil {
			return nil, err
		}
		if _, err := time.Parse("2006-01-02", o.Date); err != nil {
			return nil, errors.New("geçersiz tarih")
		}
		id := o.ID + "|" + o.Date
		if db[id] == nil {
			db[id] = &Record{ID: id, Kind: "mark"}
		}
		db[id].On = o.On
		s.touch(db[id])
		return db[id], nil
	case "autoCarry":
		id := "set:autoCarry"
		if db[id] == nil {
			db[id] = &Record{ID: id, Kind: "setting"}
		}
		db[id].On = o.On
		s.touch(db[id])
		return db[id], nil
	}
	return nil, fmt.Errorf("bilinmeyen işlem: %q", o.Op)
}

// parseQuick satır başındaki imleri okur: "o " etkinlik, "- " not, "* " önemli.
func parseQuick(v string) (text, typ string, priority bool) {
	v, typ = strings.TrimSpace(v), "task"
	for {
		mark, rest, ok := strings.Cut(v, " ")
		if rest = strings.TrimSpace(rest); !ok || rest == "" {
			return v, typ, priority
		}
		switch mark {
		case "*":
			v, priority = rest, true
			continue
		case "o", "O":
			return rest, "event", priority
		case "-", "–":
			return rest, "note", priority
		case "•":
			return rest, "task", priority
		}
		return v, typ, priority
	}
}

func (s *Store) do(o Op) (*Record, error) {
	var out *Record
	err := s.update(func(db DB) (e error) { out, e = s.apply(db, o); return })
	return out, err
}

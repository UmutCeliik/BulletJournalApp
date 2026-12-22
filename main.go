// Bullet Journal: tek dosyalık, kişisel, yerel defter uygulaması.
package main

import (
	"crypto/subtle"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

//go:embed web
var webFS embed.FS

type App struct {
	s       *Store
	token   string
	mu      sync.Mutex
	clients map[chan struct{}]bool
	last    time.Time // son pencerenin kapandığı an
	syncErr string
	key     string // hızlı ekleme kısayolu
	sig     string
	wake    chan struct{}
	quit    chan struct{}
}

type running struct {
	Port  int    `json:"port"`
	Token string `json:"token"`
}

func main() {
	s, err := newStore()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if len(os.Args) > 1 && os.Args[1] == "mcp" {
		serveMCP(s, os.Stdin, os.Stdout)
		return
	}
	hidden := len(os.Args) > 1 && os.Args[1] == "arka-plan"
	// Zaten açıksa ikinci kopya başlatma, yeni pencere aç.
	var r running
	if b, err := os.ReadFile(s.path("running.json")); err == nil && json.Unmarshal(b, &r) == nil {
		c := http.Client{Timeout: time.Second}
		req, _ := http.NewRequest("GET", fmt.Sprintf("http://127.0.0.1:%d/api/ping", r.Port), nil)
		req.Header.Set("X-Token", r.Token)
		if res, err := c.Do(req); err == nil {
			res.Body.Close()
			if res.StatusCode == 200 {
				if !hidden {
					openWindow(s, pageURL(r))
				}
				return
			}
		}
	}
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	a := &App{s: s, token: newID() + newID(), clients: map[chan struct{}]bool{}, last: time.Now().Add(2 * time.Minute),
		wake: make(chan struct{}, 1), quit: make(chan struct{})}
	r = running{ln.Addr().(*net.TCPAddr).Port, a.token}
	b, _ := json.Marshal(r)
	writeAtomic(s.path("running.json"), b)
	a.tick()
	go a.loop()
	go http.Serve(ln, a.routes())
	if s.config().Stay {
		setAutostart(true) // .exe taşındıysa başlangıç yolu yenilenir
	}
	go quickAdd(func(key string) {
		a.mu.Lock()
		a.key = key
		a.mu.Unlock()
	}, func(text string) error {
		t, typ, pri := parseQuick(text)
		_, err := s.do(Op{Op: "add", Text: &t, Type: &typ, Priority: &pri, Log: "day:" + s.today()})
		a.poke()
		return err
	})
	if hidden {
		// pencere yok, yalnızca kısayol dinlenir
	} else if os.Getenv("BUJO_NO_WINDOW") != "" {
		fmt.Println(pageURL(r))
	} else {
		openWindow(s, pageURL(r))
	}
	<-a.quit
	s.sync()
	os.Remove(s.path("running.json"))
}

func pageURL(r running) string { return fmt.Sprintf("http://127.0.0.1:%d/#%s", r.Port, r.Token) }

func (a *App) poke() {
	select {
	case a.wake <- struct{}{}:
	default:
	}
}

func (a *App) tick() {
	err := a.s.sync()
	a.s.backup()
	msg := ""
	if err != nil {
		msg = err.Error()
	}
	sig := a.s.today() + msg
	if st, e := os.Stat(a.s.path("journal.json")); e == nil {
		sig += st.ModTime().String()
	}
	if st, e := os.Stat(a.s.path("config.json")); e == nil {
		sig += st.ModTime().String()
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	a.syncErr = msg
	if sig != a.sig {
		a.sig = sig
		for c := range a.clients {
			select {
			case c <- struct{}{}:
			default:
			}
		}
	}
}

func (a *App) loop() {
	for {
		a.mu.Lock()
		wait := 4 * time.Second
		if len(a.clients) == 0 && time.Since(a.last) > 15*time.Second {
			wait = time.Minute // kimse bakmıyorken diski yorma
		}
		a.mu.Unlock()
		select {
		case <-a.wake:
		case <-time.After(wait):
		}
		a.tick()
		a.mu.Lock()
		idle := len(a.clients) == 0 && time.Since(a.last) > 10*time.Second
		a.mu.Unlock()
		if idle && !a.s.config().Stay && os.Getenv("BUJO_NO_WINDOW") == "" {
			close(a.quit)
			return
		}
	}
}

func (a *App) state() map[string]any {
	recs := []*Record{}
	if err := a.s.update(func(db DB) error { recs = db.sorted(); return nil }); err != nil {
		return map[string]any{"error": err.Error()}
	}
	exe, _ := os.Executable()
	c := a.s.config()
	a.mu.Lock()
	defer a.mu.Unlock()
	st := map[string]any{"records": recs, "today": a.s.today(), "driveDir": c.DriveDir, "syncError": a.syncErr,
		"dataDir": a.s.Dir, "exe": exe, "quickKey": a.key, "stay": c.Stay}
	if c.DriveDir == "" {
		st["driveFound"] = findDrive()
	}
	return st
}

func (a *App) routes() http.Handler {
	mux := http.NewServeMux()
	sub, _ := fs.Sub(webFS, "web")
	mux.Handle("GET /", http.FileServer(http.FS(sub)))
	api := func(pattern string, h http.HandlerFunc) {
		mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			t := r.Header.Get("X-Token")
			if r.URL.Path == "/api/events" { // EventSource başlık gönderemez
				t = r.URL.Query().Get("t")
			}
			if subtle.ConstantTimeCompare([]byte(t), []byte(a.token)) != 1 {
				http.Error(w, "yetkisiz", http.StatusForbidden)
				return
			}
			h(w, r)
		})
	}
	reply := func(w http.ResponseWriter, v any) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(v)
	}
	fail := func(w http.ResponseWriter, err error) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.WriteHeader(400)
		json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
	}
	api("GET /api/ping", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "ok") })
	api("GET /api/state", func(w http.ResponseWriter, r *http.Request) { reply(w, a.state()) })
	api("POST /api/op", func(w http.ResponseWriter, r *http.Request) {
		var o Op
		if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&o); err != nil {
			fail(w, err)
			return
		}
		rec, err := a.s.do(o)
		if err != nil {
			fail(w, err)
			return
		}
		a.poke()
		reply(w, map[string]any{"record": rec, "state": a.state()})
	})
	api("POST /api/drive", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ Dir string }
		json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in)
		var err error
		if in.Dir == "" {
			c := a.s.config()
			c.DriveDir = ""
			err = a.s.saveConfig(c)
		} else {
			err = a.s.connectDrive(in.Dir)
		}
		if err != nil {
			fail(w, err)
			return
		}
		a.tick()
		reply(w, map[string]any{"state": a.state()})
	})
	api("POST /api/stay", func(w http.ResponseWriter, r *http.Request) {
		var in struct{ On bool }
		json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&in)
		err := setAutostart(in.On)
		if err == nil {
			c := a.s.config()
			c.Stay = in.On
			err = a.s.saveConfig(c)
		}
		if err != nil {
			fail(w, err)
			return
		}
		reply(w, map[string]any{"state": a.state()})
	})
	api("GET /api/events", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		ch := make(chan struct{}, 1)
		a.mu.Lock()
		a.clients[ch] = true
		a.mu.Unlock()
		a.poke()
		defer func() {
			a.mu.Lock()
			delete(a.clients, ch)
			a.last = time.Now()
			a.mu.Unlock()
		}()
		fl := w.(http.Flusher)
		for {
			fmt.Fprint(w, "data: x\n\n")
			fl.Flush()
			select {
			case <-ch:
			case <-time.After(30 * time.Second):
			case <-r.Context().Done():
				return
			}
		}
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.Host, "127.0.0.1:") { // DNS rebinding'e karşı
			http.Error(w, "yetkisiz", http.StatusForbidden)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

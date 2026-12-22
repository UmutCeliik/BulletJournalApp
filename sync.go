package main

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// Her bilgisayar Drive'da yalnızca kendi dosyasını yazar, diğerlerininkini okur.
// Böylece Drive "çakışan kopya" üretmez ve çevrimdışı yazılanlar kaybolmaz.

const driveSub = "BulletJournal"

func writable(dir string) bool {
	f, err := os.CreateTemp(dir, ".bujo-*")
	if err != nil {
		return false
	}
	f.Close()
	os.Remove(f.Name())
	return true
}

// findDrive bilgisayardaki Google Drive klasörünü arar.
func findDrive() string {
	roots := []string{}
	if v := os.Getenv("BUJO_DRIVE_ROOT"); v != "" {
		roots = append(roots, v)
	}
	if os.PathSeparator == '\\' {
		for c := 'D'; c <= 'Z'; c++ {
			roots = append(roots, string(c)+`:\`)
		}
	}
	home, _ := os.UserHomeDir()
	roots = append(roots, home, filepath.Join(home, "Google Drive"))
	names := []string{"My Drive", "Drive'ım", "Drive’ım", "Drive'ım", "Google Drive"}
	for _, r := range roots {
		for _, n := range names {
			p := filepath.Join(r, n)
			if st, err := os.Stat(p); err == nil && st.IsDir() {
				if n == "Google Drive" && hasDir(p, names[:4]) {
					continue
				}
				return p
			}
		}
		// Başka dilde Drive: sürücü kökündeki gizli Google klasöründen tanınır.
		if _, err := os.Stat(filepath.Join(r, ".shortcut-targets-by-id")); err == nil {
			es, _ := os.ReadDir(r)
			for _, e := range es {
				p := filepath.Join(r, e.Name())
				if e.IsDir() && !strings.HasPrefix(e.Name(), ".") && !strings.HasPrefix(e.Name(), "$") && writable(p) {
					return p
				}
			}
		}
	}
	return ""
}

func hasDir(p string, names []string) bool {
	for _, n := range names {
		if st, err := os.Stat(filepath.Join(p, n)); err == nil && st.IsDir() {
			return true
		}
	}
	return false
}

func (s *Store) connectDrive(dir string) error {
	dir = strings.Trim(strings.TrimSpace(dir), `"`)
	st, err := os.Stat(dir)
	if !filepath.IsAbs(dir) || err != nil || !st.IsDir() {
		return errors.New("bu klasör bulunamadı")
	}
	if filepath.Base(dir) != driveSub {
		dir = filepath.Join(dir, driveSub)
	}
	if err := os.MkdirAll(dir, 0o700); err != nil || !writable(dir) {
		return errors.New("bu klasöre yazılamıyor")
	}
	c := s.config()
	c.DriveDir = dir
	return s.saveConfig(c)
}

func (s *Store) sync() error {
	c := s.config()
	if c.DriveDir == "" {
		return s.update(nil)
	}
	if _, err := os.Stat(c.DriveDir); err != nil {
		s.update(nil)
		return errors.New("Google Drive klasörüne ulaşılamıyor. Yazdıkların bu bilgisayarda duruyor, klasör geri gelince eşitlenecek.")
	}
	own := filepath.Join(c.DriveDir, "cihaz-"+c.DeviceID+".json")
	files, _ := filepath.Glob(filepath.Join(c.DriveDir, "cihaz-*.json"))
	remote := DB{}
	for _, f := range files {
		if b, err := os.ReadFile(f); err == nil {
			if db, err := decode(b); err == nil { // yarım inmiş dosya bir sonraki turda okunur
				merge(remote, db)
			}
		}
	}
	// Önce birleştir, sonra günü devret: böylece başka yerde bitmiş iş taşınmaz.
	unlock, err := s.lock()
	if err != nil {
		return err
	}
	db, err := s.load()
	if err != nil {
		unlock()
		return err
	}
	before := encode(db)
	merge(db, remote)
	reconcile(db)
	s.rollover(db)
	after := encode(db)
	if !bytes.Equal(before, after) {
		err = writeAtomic(s.path("journal.json"), after)
	}
	unlock()
	if err != nil {
		return err
	}
	if old, e := os.ReadFile(own); (e != nil || !bytes.Equal(old, after)) && len(db) > 0 {
		if err := writeAtomic(own, after); err != nil {
			return errors.New("Google Drive klasörüne yazılamadı: " + err.Error())
		}
	}
	return nil
}

// backup günde bir tam kopya alır, son 30 günü tutar (bilgisayarda ve Drive'da).
func (s *Store) backup() {
	b, err := os.ReadFile(s.path("journal.json"))
	if err != nil {
		return
	}
	if _, err := decode(b); err != nil {
		return
	}
	dirs := []string{s.path("yedekler")}
	if d := s.config().DriveDir; d != "" {
		if _, err := os.Stat(d); err == nil {
			dirs = append(dirs, filepath.Join(d, "yedekler"))
		}
	}
	for _, d := range dirs {
		p := filepath.Join(d, s.today()+".json")
		if _, err := os.Stat(p); err == nil {
			continue
		}
		if os.MkdirAll(d, 0o700) != nil || writeAtomic(p, b) != nil {
			continue
		}
		names, _ := filepath.Glob(filepath.Join(d, "????-??-??.json"))
		sort.Strings(names)
		for len(names) > 30 {
			os.Remove(names[0])
			names = names[1:]
		}
	}
}

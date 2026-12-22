package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
)

// openWindow defteri adres çubuğu olmayan ayrı bir pencerede açar (Edge her Windows'ta var).
func openWindow(s *Store, url string) {
	var found string
	if runtime.GOOS == "windows" {
		for _, rel := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
			for _, env := range []string{"ProgramFiles(x86)", "ProgramFiles", "LocalAppData"} {
				p := filepath.Join(os.Getenv(env), rel)
				if _, err := os.Stat(p); found == "" && os.Getenv(env) != "" && err == nil {
					found = p
				}
			}
		}
	}
	if found != "" {
		cmd := exec.Command(found, "--app="+url, "--user-data-dir="+s.path("pencere"), "--no-first-run",
			"--no-default-browser-check", "--window-size=1440,960")
		if cmd.Start() == nil {
			go cmd.Wait()
			return
		}
	}
	if runtime.GOOS == "windows" {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	} else {
		exec.Command("xdg-open", url).Start()
	}
}

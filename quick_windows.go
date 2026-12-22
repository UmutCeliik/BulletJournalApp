package main

import (
	"errors"
	"os"
	"os/exec"
	"runtime"
	"syscall"
	"unsafe"
)

// Hızlı ekleme: Ctrl+Alt+B her programda küçük bir not kâğıdı açar.

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	gdi32    = syscall.NewLazyDLL("gdi32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
)

func u(name string, a ...uintptr) uintptr { r, _, _ := user32.NewProc(name).Call(a...); return r }
func gdi(name string, a ...uintptr) uintptr {
	r, _, _ := gdi32.NewProc(name).Call(a...)
	return r
}

// Windows'a adresi verilen her şey genel değişkende durur: Go yığını taşıyabilir,
// yalnızca uintptr olarak bilinen belleği de toplayabilir.
var (
	msg    winMsg
	class  wndClass
	typed  [2048]uint16
	pinned = map[string]*uint16{}
)

func wstr(s string) uintptr {
	if pinned[s] == nil {
		pinned[s], _ = syscall.UTF16PtrFromString(s)
	}
	return uintptr(unsafe.Pointer(pinned[s]))
}

type wndClass struct {
	size, style                        uint32
	proc                               uintptr
	clsExtra, wndExtra                 int32
	instance, icon, cursor, background uintptr
	menu, name                         uintptr
	iconSm                             uintptr
}
type winMsg struct {
	hwnd           uintptr
	message        uint32
	wParam, lParam uintptr
	time           uint32
	x, y           int32
	_              uint32
}

const (
	paper = 0x7DE2F9 // BGR: sarı not kâğıdı
	ink   = 0x6B3122
	red   = 0x3E2FC2
	hint  = "Bugüne ekle    (o etkinlik, - not, * önemli)"
)

// quickAdd kısayolu dinler; kısayolun adını veya boş metin (alınamadı) bildirir.
func quickAdd(ready func(key string), save func(text string) error) {
	runtime.LockOSThread()
	if p := user32.NewProc("SetProcessDpiAwarenessContext"); p.Find() == nil {
		p.Call(^uintptr(3)) // ekran başına DPI, bulanık çizimi önler
	}
	key := ""
	for _, k := range []struct {
		vk   uintptr
		name string
	}{{'B', "Ctrl+Alt+B"}, {'J', "Ctrl+Alt+J"}} {
		if u("RegisterHotKey", 0, 1, 0x4000|0x1|0x2, k.vk) != 0 {
			key = k.name
			break
		}
	}
	ready(key)
	if key == "" {
		return
	}
	scale := 96
	if p := user32.NewProc("GetDpiForSystem"); p.Find() == nil {
		r, _, _ := p.Call()
		scale = int(r)
	}
	px := func(n int) uintptr { return uintptr(n * scale / 96) }
	inst, _, _ := kernel32.NewProc("GetModuleHandleW").Call(0)
	brush := gdi("CreateSolidBrush", paper)
	var edit, label uintptr
	failed := false
	proc := syscall.NewCallback(func(h, code, wp, lp uintptr) uintptr {
		switch uint32(code) {
		case 0x0006: // WM_ACTIVATE: başka yere tıklanınca kapan, yazılan kalsın
			if wp&0xffff == 0 {
				u("ShowWindow", h, 0)
			} else {
				u("SetFocus", edit)
			}
			return 0
		case 0x0010: // WM_CLOSE
			u("ShowWindow", h, 0)
			return 0
		case 0x0133, 0x0138: // WM_CTLCOLOREDIT, WM_CTLCOLORSTATIC
			c := uintptr(ink)
			if lp == label && failed {
				c = red
			}
			gdi("SetTextColor", wp, c)
			gdi("SetBkColor", wp, paper)
			return brush
		}
		return u("DefWindowProcW", h, code, wp, lp)
	})
	class = wndClass{proc: proc, instance: inst, cursor: u("LoadCursorW", 0, 32512), background: brush, name: wstr("BulletJournalHizli")}
	class.size = uint32(unsafe.Sizeof(class))
	u("RegisterClassExW", uintptr(unsafe.Pointer(&class)))
	w, h := px(520), px(104)
	win := u("CreateWindowExW", 0x8|0x80, wstr("BulletJournalHizli"), wstr("Hızlı ekle"), 0x80000000|0x00800000,
		(u("GetSystemMetrics", 0)-w)/2, u("GetSystemMetrics", 1)/4, w, h, 0, 0, inst, 0)
	label = u("CreateWindowExW", 0, wstr("STATIC"), wstr(hint), 0x50000000, px(20), px(12), w-px(40), px(26), win, 0, inst, 0)
	edit = u("CreateWindowExW", 0, wstr("EDIT"), 0, 0x50000000|0x80, px(20), px(46), w-px(40), px(40), win, 0, inst, 0)
	font := func(size int) uintptr {
		return gdi("CreateFontW", -px(size), 0, 0, 0, 400, 0, 0, 0, 1, 0, 0, 5, 0, wstr("Segoe Print"))
	}
	u("SendMessageW", label, 0x30, font(13), 0)
	u("SendMessageW", edit, 0x30, font(20), 0)
	u("SendMessageW", edit, 0xC5, 2000, 0) // EM_LIMITTEXT
	say := func(s string, bad bool) {
		failed = bad
		u("SetWindowTextW", label, wstr(s))
		u("InvalidateRect", label, 0, 1)
	}
	m := &msg
	pm := uintptr(unsafe.Pointer(m))
	for int32(u("GetMessageW", pm, 0, 0, 0)) > 0 {
		switch {
		case m.message == 0x0312: // WM_HOTKEY
			if u("IsWindowVisible", win) != 0 {
				u("ShowWindow", win, 0)
				continue
			}
			say(hint, false)
			u("ShowWindow", win, 5)
			u("SetForegroundWindow", win)
			u("SetFocus", edit)
			continue
		case m.message == 0x0100 && m.hwnd == edit && m.wParam == 0x1B: // Esc
			u("SetWindowTextW", edit, wstr(""))
			u("ShowWindow", win, 0)
			continue
		case m.message == 0x0100 && m.hwnd == edit && m.wParam == 0x0D: // Enter
			u("GetWindowTextW", edit, uintptr(unsafe.Pointer(&typed[0])), uintptr(len(typed)))
			if text := syscall.UTF16ToString(typed[:]); text != "" {
				if err := save(text); err != nil {
					say("Eklenemedi: "+err.Error(), true)
					continue
				}
			}
			u("SetWindowTextW", edit, wstr(""))
			u("ShowWindow", win, 0)
			continue
		}
		u("TranslateMessage", pm)
		u("DispatchMessageW", pm)
	}
}

// setAutostart Windows oturumu açılınca defteri penceresiz başlatır (yalnızca bu kullanıcı için).
func setAutostart(on bool) error {
	const key = `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	args := []string{"add", key, "/v", "BulletJournal", "/t", "REG_SZ", "/d", `"` + exe + `" arka-plan`, "/f"}
	if !on {
		args = []string{"delete", key, "/v", "BulletJournal", "/f"}
	}
	cmd := exec.Command("reg.exe", args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if err := cmd.Run(); err != nil && on {
		return errors.New("Windows başlangıcına eklenemedi")
	}
	return nil
}

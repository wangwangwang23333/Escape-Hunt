// Build using Go 1.21+ with GOOS=windows GOARCH=amd64 CGO_ENABLED=0
// go build -trimpath -ldflags="-s -w -H=windowsgui" -o "禁闭逃杀.exe" .
package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"syscall"
	"time"
	"unsafe"
)

const (
	title    = "禁闭逃杀 · 主持台"
	class    = "EscapeHunt.LocalDesk.v1"
	wmUpdate = 0x8001 // WM_APP + 1
	wmReopen = 0x8002
	openID   = 101
	savesID  = 102
	stopID   = 103
)

var (
	kernel = syscall.NewLazyDLL("kernel32.dll")
	user   = syscall.NewLazyDLL("user32.dll").NewProc
	shell  = syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW")
	gdi    = syscall.NewLazyDLL("gdi32.dll").NewProc

	stop     = make(chan struct{})
	updates  = make(chan status, 2)
	saves    string
	home     string
	stopping bool
)

func wide(s string) *uint16 {
	p, _ := syscall.UTF16PtrFromString(s)
	return p
}

func dialog(w uintptr, message string, flags uintptr) uintptr {
	r, _, _ := user("MessageBoxW").Call(w, uintptr(unsafe.Pointer(wide(message))), uintptr(unsafe.Pointer(wide(title))), flags)
	return r
}

func open(w uintptr, target string) {
	if target == "" || stopping {
		return
	}
	r, _, _ := shell.Call(w, uintptr(unsafe.Pointer(wide("open"))), uintptr(unsafe.Pointer(wide(target))), 0, 0, 1)
	if r <= 32 {
		dialog(w, "请手动打开\n"+target, 0x40)
	}
}

func start(w uintptr) {
	notify := func(s status) {
		updates <- s
		user("PostMessageW").Call(w, wmUpdate, 0, 0)
	}
	file, err := os.Executable()
	message := unzip
	if err == nil {
		root := filepath.Dir(file)
		game := filepath.Join(root, "game")
		cmd := exec.Command(filepath.Join(root, "runtime", "node.exe"), "--no-warnings", filepath.Join(game, "desktop", "boot.cjs"))
		cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: 0x08000000} // CREATE_NO_WINDOW
		cmd.Dir, cmd.Env = game, environment(saves)
		message = runServer(cmd, stop, notify)
	}
	notify(status{Message: message})
}

// All GUI state, including shutdown, is handled on the Win32 message thread.
func windowProc(w, msg, wp, lp uintptr) uintptr {
	switch msg {
	case wmUpdate:
		select {
		case s := <-updates:
			if s.ready() {
				if !stopping {
					home = s.URL
					showReady(s)
					if os.Getenv("FLOOR_NO_OPEN") != "1" {
						open(w, home)
					}
				}
			} else {
				if s.Message != "" {
					dialog(w, s.Message, 0x10)
				}
				user("DestroyWindow").Call(w)
			}
		default:
		}
	case wmReopen:
		user("ShowWindow").Call(w, 9) // SW_RESTORE
		user("SetForegroundWindow").Call(w)
		if os.Getenv("FLOOR_NO_OPEN") != "1" {
			open(w, home)
		}
	case 0x111: // WM_COMMAND
		switch wp & 0xffff {
		case openID:
			open(w, home)
		case savesID:
			if home != "" {
				open(w, saves)
			}
		case stopID, 2:
			user("PostMessageW").Call(w, 0x10, 0, 0)
		}
	case 0x10, 0x16: // WM_CLOSE / WM_ENDSESSION
		if stopping || (msg == 0x16 && wp == 0) {
			break
		}
		// A title-bar close can accidentally disconnect everyone.
		if msg == 0x10 && home != "" && dialog(w, "保存并退出主持台？\n所有玩家将断开连接，重新启动后可继续对局。", 0x124) != 6 {
			break
		}
		if stopping {
			break
		} // The confirmation dialog may have received WM_ENDSESSION.
		stopping = true
		close(stop)
		showStopping()
	case 2: // WM_DESTROY
		user("PostQuitMessage").Call(0)
	case 0x138: // WM_CTLCOLORSTATIC
		return labelColor(wp, lp)
	default:
		result, _, _ := user("DefWindowProcW").Call(w, msg, wp, lp)
		return result
	}
	return 0
}

func singleInstance() bool {
	// The handle stays open for the process lifetime and is released even
	// on force-quit. The Local namespace targets this interactive session.
	mutex, _, err := kernel.NewProc("CreateMutexW").Call(0, 0, uintptr(unsafe.Pointer(wide("Local\\"+class))))
	if mutex == 0 {
		dialog(0, "无法检查已有主持台，请重新启动。", 0x10)
		return false
	}
	if err != syscall.Errno(183) {
		return true
	} // ERROR_ALREADY_EXISTS
	for i := 0; i < 40; i++ {
		w, _, _ := user("FindWindowW").Call(uintptr(unsafe.Pointer(wide(class))), 0)
		if w != 0 {
			user("SetForegroundWindow").Call(w)
			user("PostMessageW").Call(w, wmReopen, 0, 0)
			return false
		}
		time.Sleep(50 * time.Millisecond)
	}
	dialog(0, "主持台正在启动或退出，请稍候再试。", 0x40)
	return false
}

func main() {
	runtime.LockOSThread()
	user("SetProcessDPIAware").Call()
	if !singleInstance() {
		return
	}
	saves = savePath()
	if saves == "" {
		dialog(0, "未找到本机存档目录，请检查当前用户的本地应用数据目录。", 0x10)
		return
	}
	ole := syscall.NewLazyDLL("ole32.dll")
	if hr, _, _ := ole.NewProc("OleInitialize").Call(0); hr <= 1 {
		defer ole.NewProc("OleUninitialize").Call()
	}

	w := window()
	if w == 0 {
		dialog(0, "无法打开主持台窗口，请重启后重试。", 0x10)
		return
	}
	go start(w)
	var msg struct {
		hwnd      uintptr
		code      uint32
		wp, lp    uintptr
		timestamp uint32
		x, y      int32
		private   uint32
	}
	get := user("GetMessageW")
	isDialog := user("IsDialogMessageW")
	translate, dispatch := user("TranslateMessage"), user("DispatchMessageW")
	for {
		r, _, _ := get.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(r) <= 0 {
			break
		}
		if handled, _, _ := isDialog.Call(w, uintptr(unsafe.Pointer(&msg))); handled == 0 {
			translate.Call(uintptr(unsafe.Pointer(&msg)))
			dispatch.Call(uintptr(unsafe.Pointer(&msg)))
		}
	}
}

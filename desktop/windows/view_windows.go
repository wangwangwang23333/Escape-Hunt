package main

import (
	"syscall"
	"unsafe"
)

// The application owns one non-resizable window for the server's lifetime.
// Its brushes and fonts are created once and released on process exit.
const (
	background = 0x2e1b0e // COLORREF is 0x00bbggrr
	white      = 0xfff8f4
	muted      = 0xddc2ac
	mint       = 0xc1de72
	orange     = 0x70adff
)

var view struct {
	brush, headline, local, mobile, hint, launch, folder, quit uintptr
	colors                                                     map[uintptr]uintptr
}

func labelColor(dc, control uintptr) uintptr {
	gdi("SetBkColor").Call(dc, background)
	gdi("SetTextColor").Call(dc, view.colors[control])
	return view.brush
}

func setText(label uintptr, text string) {
	user("SetWindowTextW").Call(label, uintptr(unsafe.Pointer(wide(text))))
}

func showReady(s status) {
	view.colors[view.headline] = mint
	setText(view.headline, "●  运行中")
	setText(view.local, s.URL)
	if s.LAN == "" {
		view.colors[view.mobile] = orange
		setText(view.mobile, "未找到局域网地址")
		setText(view.hint, "可先在电脑上练习。连接家庭 Wi-Fi 后重新启动即可联机。")
	} else {
		setText(view.mobile, s.LAN)
		setText(view.hint, "手机连同一 Wi-Fi，扫描房间二维码。游戏时请保留此窗口。")
	}
	user("EnableWindow").Call(view.launch, 1)
	user("EnableWindow").Call(view.folder, 1)
	user("SetFocus").Call(view.launch)
}

func showStopping() {
	setText(view.headline, "保存中…")
	setText(view.hint, "正在保存对局，完成后窗口将自动关闭。")
	for _, b := range []uintptr{view.launch, view.folder, view.quit} {
		user("EnableWindow").Call(b, 0)
	}
}

func window() uintptr {
	h, _, _ := kernel.NewProc("GetModuleHandleW").Call(0)
	icon, _, _ := user("LoadIconW").Call(h, 1)
	if icon == 0 {
		icon, _, _ = user("LoadIconW").Call(0, 32512)
	}
	cursor, _, _ := user("LoadCursorW").Call(0, 32512)
	view.brush, _, _ = gdi("CreateSolidBrush").Call(background)
	view.colors = make(map[uintptr]uintptr)
	name := wide(class)
	var wc struct { // WNDCLASSW
		style                         uint32
		proc                          uintptr
		classExtra, windowExtra       int32
		instance, icon, cursor, brush uintptr
		menu, name                    *uint16
	}
	wc.proc = syscall.NewCallback(windowProc)
	wc.instance, wc.icon, wc.cursor, wc.brush, wc.name = h, icon, cursor, view.brush, name
	registered, _, _ := user("RegisterClassW").Call(uintptr(unsafe.Pointer(&wc)))
	if registered == 0 {
		return 0
	}

	dc, _, _ := user("GetDC").Call(0)
	dpi, _, _ := gdi("GetDeviceCaps").Call(dc, 90) // LOGPIXELSY
	user("ReleaseDC").Call(0, dc)
	if dpi == 0 {
		dpi = 96
	}
	scale := func(n uintptr) uintptr { return (n*dpi + 48) / 96 }
	const style = 0x00ca0000 // WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX
	var bounds, work struct{ left, top, right, bottom int32 }
	bounds.right, bounds.bottom = int32(scale(520)), int32(scale(264))
	user("AdjustWindowRect").Call(uintptr(unsafe.Pointer(&bounds)), style, 0)
	width, height := bounds.right-bounds.left, bounds.bottom-bounds.top
	user("SystemParametersInfoW").Call(48, 0, uintptr(unsafe.Pointer(&work)), 0) // SPI_GETWORKAREA
	x, y := (work.left+work.right-width)/2, (work.top+work.bottom-height)/2
	create := user("CreateWindowExW")
	w, _, _ := create.Call(0, uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(wide(title))), style,
		uintptr(max(x, work.left)), uintptr(max(y, work.top)), uintptr(width), uintptr(height), 0, 0, h, 0)
	if w == 0 {
		return 0
	}

	font := func(size, weight uintptr) uintptr {
		f, _, _ := gdi("CreateFontW").Call(-scale(size), 0, 0, 0, weight, 0, 0, 0, 1, 0, 0, 5, 0,
			uintptr(unsafe.Pointer(wide("Microsoft YaHei UI"))))
		return f
	}
	heading, body, small := font(23, 700), font(16, 400), font(14, 400)
	child := func(kind, text string, flags, id, left, top, width, height, face, color uintptr) uintptr {
		const visibleChild = 0x50000000 // WS_CHILD | WS_VISIBLE
		handle, _, _ := create.Call(0, uintptr(unsafe.Pointer(wide(kind))), uintptr(unsafe.Pointer(wide(text))),
			visibleChild|flags, scale(left), scale(top), scale(width), scale(height), w, id, h, 0)
		view.colors[handle] = color
		user("SendMessageW").Call(handle, 0x30, face, 0) // WM_SETFONT
		return handle
	}

	logo := child("STATIC", "", 3, 0, 26, 28, 32, 32, 0, white) // SS_ICON
	user("SendMessageW").Call(logo, 0x170, icon, 0)             // STM_SETICON
	child("STATIC", "禁闭逃杀", 0, 0, 70, 14, 220, 30, heading, white)
	child("STATIC", "职业版  ·  局域网主持台", 0, 0, 70, 45, 240, 25, small, muted)
	view.headline = child("STATIC", "启动中…", 2, 0, 328, 28, 164, 30, body, orange)
	child("STATIC", "电脑主持", 0, 0, 28, 84, 80, 28, body, muted)
	child("STATIC", "手机加入", 0, 0, 28, 117, 80, 28, body, muted)
	const selectable = 0x10800 // WS_TABSTOP | ES_READONLY, so addresses can be copied
	view.local = child("EDIT", "正在打开本机存档…", selectable, 0, 128, 84, 364, 28, body, white)
	view.mobile = child("EDIT", "正在检查局域网…", selectable, 0, 128, 117, 364, 28, body, white)
	view.hint = child("STATIC", "首次启动时，请允许主持台访问家庭专用网络。", 0, 0, 28, 157, 464, 43, small, muted)

	const tabStop = 0x10000
	const disabled = 0x08000000
	view.launch = child("BUTTON", "打开主持台", tabStop|disabled|1, openID, 26, 201, 178, 40, body, 0)
	view.folder = child("BUTTON", "查看存档", tabStop|disabled, savesID, 216, 201, 126, 40, body, 0)
	view.quit = child("BUTTON", "保存并退出", tabStop, stopID, 354, 201, 140, 40, body, 0)
	user("ShowWindow").Call(w, 5)
	user("UpdateWindow").Call(w)
	return w
}

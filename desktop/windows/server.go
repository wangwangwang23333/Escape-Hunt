package main

import (
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

// The browser can only be launched for a known, loopback game origin.
type status struct {
	Status, URL, LAN, Message string
}

func (s status) ready() bool {
	switch s.URL {
	case "http://127.0.0.1:8080/", "http://127.0.0.1:8088/", "http://127.0.0.1:5173/":
		return s.Status == "ready"
	}
	return false
}

func savePath() string {
	if custom := os.Getenv("FLOOR_DATA_DIR"); custom != "" {
		dir, _ := filepath.Abs(custom)
		return dir
	}
	if base := os.Getenv("LOCALAPPDATA"); filepath.IsAbs(base) {
		return filepath.Join(base, "EscapeHunt", "saves")
	}
	return ""
}

// Do not pass NODE_OPTIONS, debug hooks or parent application credentials on.
func environment(dir string) []string {
	env := []string{"FLOOR_DATA_DIR=" + dir}
	for _, k := range strings.Fields("SystemRoot WINDIR TEMP TMP APPDATA LOCALAPPDATA USERPROFILE HOMEDRIVE HOMEPATH USERNAME PROGRAMDATA") {
		if v, ok := os.LookupEnv(k); ok {
			env = append(env, k+"="+v)
		}
	}
	return env
}

const unzip = "无法启动主持台。请完整解压压缩包，保留 runtime 和 game 文件夹后重试。"

// The Windows GUI owns the writing end of stdin. On an abnormal launcher
// exit Windows closes that handle, allowing boot.cjs to checkpoint via EOF.
func runServer(cmd *exec.Cmd, stop <-chan struct{}, notify func(status)) string {
	in, err := cmd.StdinPipe()
	if err != nil {
		return unzip
	}
	defer in.Close()
	out, err := cmd.StdoutPipe()
	if err != nil {
		return unzip
	}
	defer out.Close()
	if err := cmd.Start(); err != nil {
		return unzip
	}

	handshake := make(chan status, 1)
	exited := make(chan struct{})
	go func() {
		var s status
		if json.NewDecoder(io.LimitReader(out, 16384)).Decode(&s) != nil {
			s = status{}
		}
		handshake <- s
		io.Copy(io.Discard, out)
		cmd.Wait()
		close(exited)
	}()

	var message string
	timer := time.NewTimer(30 * time.Second)
	defer timer.Stop()
	select {
	case s := <-handshake:
		switch {
		case s.ready():
			notify(s)
			select {
			case <-stop:
			case <-exited:
				return "主持台意外停止了。请重新启动，再进入原房间。"
			}
		case s.Status == "error" && s.Message != "":
			message = s.Message
		default:
			message = unzip
		}
	case <-timer.C:
		message = "启动超时。请检查系统是否拦截了主持台，再重新启动。"
	case <-stop:
	}

	io.WriteString(in, "stop\n")
	in.Close()
	select {
	case <-exited:
	case <-time.After(10 * time.Second):
		cmd.Process.Kill()
		<-exited
		return "主持台未能正常退出。下次启动时请检查存档。"
	}
	return message
}

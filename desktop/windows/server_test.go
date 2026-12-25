package main

import (
	"bufio"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestSettings(t *testing.T) {
	t.Setenv("NODE_OPTIONS", "--require=unknown.cjs")
	t.Setenv("FLOOR_DATA_DIR", "")
	t.Setenv("LOCALAPPDATA", t.TempDir())
	defaultDir := filepath.Join(os.Getenv("LOCALAPPDATA"), "EscapeHunt", "saves")
	if savePath() != defaultDir {
		t.Fatal(savePath())
	}
	custom := filepath.Join(t.TempDir(), "新 存档")
	t.Setenv("FLOOR_DATA_DIR", custom)
	if savePath() != custom {
		t.Fatal(savePath())
	}
	env := strings.Join(environment(savePath()), "\n")
	if !strings.Contains(env, "FLOOR_DATA_DIR="+custom) || strings.Contains(env, "NODE_OPTIONS=") {
		t.Fatal(env)
	}
}

func TestChild(t *testing.T) {
	mode := os.Getenv("FAKE_CHILD")
	if mode == "" {
		return
	}
	switch mode {
	case "ready", "crash":
		fmt.Println(`{"status":"ready","url":"http://127.0.0.1:8088/","lan":"http://192.168.0.1:8088/join"}`)
	case "error":
		fmt.Println(`{"status":"error","message":"存档目录已锁定"}`)
	case "external":
		fmt.Println(`{"status":"ready","url":"http://example.org/"}`)
	case "malformed":
		fmt.Println("invalid")
	}
	if mode == "crash" {
		os.Exit(1)
	}
	if line, err := bufio.NewReader(os.Stdin).ReadString('\n'); line == "stop\n" && err == nil {
		if err := os.WriteFile(os.Getenv("FLOOR_DATA_DIR"), []byte("done"), 0600); err != nil {
			os.Exit(2)
		}
	}
	os.Exit(0)
}

func TestLifecycle(t *testing.T) {
	for _, tc := range []struct {
		mode      string
		ready     bool
		errorText string
	}{
		{"ready", true, ""},
		{"crash", true, "意外停止"},
		{"error", false, "存档目录已锁定"},
		{"external", false, unzip},
		{"malformed", false, unzip},
		{"cancel", false, ""},
	} {
		t.Run(tc.mode, func(t *testing.T) {
			stopped := filepath.Join(t.TempDir(), "已退出")
			cmd := exec.Command(os.Args[0], "-test.run=^TestChild$")
			cmd.Env = append(environment(stopped), "FAKE_CHILD="+tc.mode)
			stop := make(chan struct{})
			if tc.mode == "cancel" {
				close(stop)
			}
			ready := false
			msg := runServer(cmd, stop, func(s status) {
				ready = true
				if s.LAN != "http://192.168.0.1:8088/join" {
					t.Error(s)
				}
				if tc.mode != "crash" {
					close(stop)
				}
			})
			if ready != tc.ready || (msg == "") != (tc.errorText == "") || !strings.Contains(msg, tc.errorText) {
				t.Errorf("ready %v, message %q", ready, msg)
			}
			if tc.mode != "crash" {
				if _, err := os.Stat(stopped); err != nil {
					t.Fatal("missing stop signal", err)
				}
			}
		})
	}
}

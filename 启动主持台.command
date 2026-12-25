#!/bin/zsh -f
# Keep the server in the foreground so the terminal owns its lifetime.
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PORT="${PORT:-8080}"
if [[ -n ${FLOOR_DATA_DIR:-} ]]; then
  export FLOOR_DATA_DIR="${FLOOR_DATA_DIR:a}"
fi
cd -- "${0:A:h}" || exit 1

if [[ $PORT != 8080 && $PORT != 8088 && $PORT != 5173 ]]; then
  print -u2 '请选择网页端口 8080、8088 或 5173。'
  exit 1
fi
home_url="http://127.0.0.1:$PORT/"

desk_status() {
  local body
  body=$(curl -q --silent --fail --noproxy '*' --max-time 2 --max-filesize 32768 "${home_url}api/config") || {
    # A refused connection is the only reason to start a new server.
    [[ $? == 7 ]] && return 1
    return 2
  }
  [[ $(/usr/bin/plutil -extract app raw -o - - <<<"$body" 2>/dev/null) == floor-desk ]] && return 0
  return 2
}

open_desk() {
  [[ ${FLOOR_NO_OPEN:-} == 1 ]] && return 0
  open "$home_url" || print -u2 "请在浏览器中打开 $home_url"
}

desk_status
case $? in
  0)
    print "主持台已在运行。$home_url"
    open_desk
    exit 0 ;;
  2)
    print -u2 "无法确认端口 $PORT 上的服务。请检查原启动窗口或另设 PORT。"
    exit 1 ;;
esac

if ! node --no-warnings -e 'require("node:sqlite")' 2>/dev/null; then
  print -u2 '请安装支持内置 SQLite 的 Node.js 22.13 或更高版本，推荐 Node.js 24。'
  exit 1
fi

wait_for_desk() {
  for i in {1..60}; do
    sleep 0.2
    desk_status
    case $? in
      0) open_desk; return 0 ;;
      2) break ;;
    esac
  done
  print -u2 "尚未确认服务状态。请查看原启动窗口，待服务就绪后访问 $home_url"
  return 1
}

# Two Terminal windows can both get a refusal before Node binds the port.
# The kernel releases this advisory lock on exit, even after a crash.
umask 077
lock="${TMPDIR:-/tmp}/floor-desk.$UID.$PORT.lock"
if zmodload zsh/system && zsystem supports flock; then
  : >> "$lock" || exit 1
  if ! zsystem flock -e -t 0 "$lock"; then
    print '另一窗口正在启动主持台，请稍候。'
    wait_for_desk
    exit $?
  fi
fi
if [[ ${FLOOR_NO_OPEN:-} != 1 ]]; then
  wait_for_desk </dev/null &
fi
exec node server.cjs

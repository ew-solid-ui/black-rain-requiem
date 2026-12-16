#!/usr/bin/env bash
# 可选的一键部署脚本：提交并推送到 main，然后尝试启用 GitHub Pages 的 Actions 构建。
# 用法：pnpm deploy:github "提交说明"
# token 优先取环境变量 GITHUB_TOKEN，其次读取 .trae/.config 中的 “git token”。
set -euo pipefail

REPO_SLUG="ew-solid-ui/black-rain-requiem"
BRANCH="main"
COMMIT_MSG="${1:-chore: deploy}"
CONFIG_FILE="${GITHUB_CONFIG_FILE:-/Users/eveningwater/Desktop/eveningwater-open-project/ew-color-picker-v2/.trae/.config}"

cd "$(dirname "$0")/.."

TOKEN="${GITHUB_TOKEN:-}"
if [ -z "$TOKEN" ] && [ -f "$CONFIG_FILE" ]; then
  TOKEN="$(awk -F': *' '/^git token/ {print $2}' "$CONFIG_FILE" | tr -d '[:space:]')"
fi
if [ -z "$TOKEN" ]; then
  echo "未找到 GitHub token：请设置 GITHUB_TOKEN，或在 $CONFIG_FILE 中配置 git token" >&2
  exit 1
fi
# Git HTTPS 使用 Basic 认证；同一个 token 的 Bearer 认证仅适用于部分 API 请求。
GIT_AUTH="$(printf 'x-access-token:%s' "$TOKEN" | base64 | tr -d '[:space:]')"

# 1. 本地仓库初始化；remote 只保存普通 HTTPS 地址，不写入 token。
if [ ! -d .git ]; then
  git init -q
  git checkout -q -b "$BRANCH"
fi
if ! git remote get-url origin >/dev/null 2>&1; then
  git remote add origin "https://github.com/${REPO_SLUG}.git"
fi

git add -A
if ! git diff --cached --quiet; then
  git -c user.name="eveningwater" -c user.email="eveningwater@users.noreply.github.com" \
    commit -q -m "$COMMIT_MSG"
else
  echo "没有需要提交的改动，直接推送当前分支"
fi

# 2. token 仅通过本次命令的 Basic 请求头传递，不写入 remote 或 .git/config。
PUSHED=0
for attempt in 1 2 3; do
  if git -c http.extraHeader="Authorization: Basic ${GIT_AUTH}" \
    push "https://github.com/${REPO_SLUG}.git" "HEAD:${BRANCH}"; then
    PUSHED=1
    break
  fi
  if [ "$attempt" -lt 3 ]; then
    echo "推送失败，3 秒后进行第 ${attempt}/3 次重试……" >&2
    sleep 3
  fi
done
if [ "$PUSHED" -ne 1 ]; then
  echo "推送失败：请检查网络、仓库权限与 token 是否有效" >&2
  exit 1
fi

# 3. 确保 Pages 使用 GitHub Actions 作为构建来源（已启用时接口返回 200）。
API="https://api.github.com/repos/${REPO_SLUG}/pages"
RESPONSE_FILE="$(mktemp)"
trap 'rm -f "$RESPONSE_FILE"' EXIT
STATUS="$(curl -sS -o "$RESPONSE_FILE" -w '%{http_code}' \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Accept: application/vnd.github+json" \
  "$API" || true)"

if [ "$STATUS" = "404" ]; then
  CREATE_STATUS="$(curl -sS -o "$RESPONSE_FILE" -w '%{http_code}' \
    -X POST \
    -H "Authorization: Bearer ${TOKEN}" \
    -H "Accept: application/vnd.github+json" \
    -H "Content-Type: application/json" \
    -d '{"build_type":"workflow"}' \
    "$API" || true)"
  if [ "$CREATE_STATUS" = "201" ] || [ "$CREATE_STATUS" = "200" ]; then
    echo "已启用 GitHub Pages（Actions 构建）"
  else
    echo "启用 GitHub Pages 失败（HTTP ${CREATE_STATUS}），请在仓库 Settings → Pages 手动选择 GitHub Actions"
  fi
elif [ "$STATUS" = "200" ]; then
  echo "GitHub Pages 已启用；若 Source 不是 GitHub Actions，请到 Settings → Pages 调整"
else
  echo "Pages 状态检查返回 HTTP ${STATUS}，若构建未触发请到仓库 Settings → Pages 手动选择 GitHub Actions"
fi

echo "推送完成：https://github.com/${REPO_SLUG}"
echo "Actions 构建完成后访问：https://ew-solid-ui.github.io/black-rain-requiem/"

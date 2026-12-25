#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

mkdir -p "$SCRIPT_DIR/data"

# 优先使用跨平台 Node.js 交互向导（支持模型连通性实时测试）
if command -v node >/dev/null 2>&1; then
  exec node "$SCRIPT_DIR/scripts/setup.mjs" "$@"
fi

# 若云主机仅安装 Docker 未装宿主机 Node.js，自动启用纯 Bash 快速配置兜底
echo "============================================================"
echo "   食药明鉴 · MediKagami  快速配置向导 (纯 Shell / Docker 模式)"
echo "============================================================"
echo "（未检测到宿主机 Node.js，将直接为您生成 Docker 所需的 .env 文件）"
echo ""

echo "请选择 OpenAI 兼容模型平台："
echo "  1) 阿里云百炼 DashScope (qwen-vl-plus / qwen-plus) [推荐]"
echo "  2) 智谱 BigModel (glm-4v-flash / glm-4-flash)"
echo "  3) 硅基流动 SiliconFlow (Qwen2.5-VL)"
echo "  4) 自定义 OpenAI 兼容接口"
echo "  5) 暂不配置 API Key（演示保护模式，0 费用体验）"
read -r -p "请输入序号 [1]: " CHOICE
CHOICE="${CHOICE:-1}"

AI_BASE_URL="https://dashscope.aliyuncs.com/compatible-mode/v1"
AI_VISION_MODEL="qwen-vl-plus"
AI_CHAT_MODEL="qwen-plus"
AI_API_KEY="your_api_key_here"
AI_EMBEDDING_MODEL=""

case "$CHOICE" in
  2)
    AI_BASE_URL="https://open.bigmodel.cn/api/paas/v4"
    AI_VISION_MODEL="glm-4v-flash"
    AI_CHAT_MODEL="glm-4-flash"
    ;;
  3)
    AI_BASE_URL="https://api.siliconflow.cn/v1"
    AI_VISION_MODEL="Qwen/Qwen2.5-VL-72B-Instruct"
    AI_CHAT_MODEL="Qwen/Qwen2.5-72B-Instruct"
    ;;
  4)
    read -r -p "请输入 OpenAI 兼容 Base URL: " AI_BASE_URL
    read -r -p "请输入视觉模型名 [qwen-vl-plus]: " INPUT_VM
    AI_VISION_MODEL="${INPUT_VM:-qwen-vl-plus}"
    read -r -p "请输入推理对话模型名 [qwen-plus]: " INPUT_CM
    AI_CHAT_MODEL="${INPUT_CM:-qwen-plus}"
    ;;
  5)
    echo "-> 已选择演示保护模式。"
    ;;
esac

if [ "$CHOICE" != "5" ]; then
  read -r -p "请输入 API Key（留空则进入演示保护模式）: " INPUT_KEY
  if [ -n "$INPUT_KEY" ]; then
    AI_API_KEY="$INPUT_KEY"
  fi
fi

read -r -p "开启评委演示账号一键登录 (true/false) [true]: " ENABLE_DEMO_LOGIN
ENABLE_DEMO_LOGIN="${ENABLE_DEMO_LOGIN:-true}"

read -r -p "单用户每日 AI 调用上限 [20]: " USER_DAILY_AI_LIMIT
USER_DAILY_AI_LIMIT="${USER_DAILY_AI_LIMIT:-20}"

read -r -p "全站每日 AI 调用硬熔断上限 [300]: " DAILY_REQUEST_LIMIT
DAILY_REQUEST_LIMIT="${DAILY_REQUEST_LIMIT:-300}"

read -r -p "静态示例图对象存储 / CDN 域名（可选，留空走本地 /samples）: " ASSET_BASE_URL
ASSET_BASE_URL="${ASSET_BASE_URL:-}"

read -r -p "宿主机对外端口 [3000]: " APP_PORT
APP_PORT="${APP_PORT:-3000}"

cat > "$SCRIPT_DIR/.env" <<EOF
# 食药明鉴 · MediKagami Docker 生产配置（由 setup.sh 生成）
AI_BASE_URL=${AI_BASE_URL}
AI_API_KEY=${AI_API_KEY}
AI_VISION_MODEL=${AI_VISION_MODEL}
AI_CHAT_MODEL=${AI_CHAT_MODEL}
AI_EMBEDDING_MODEL=${AI_EMBEDDING_MODEL}
DATABASE_PATH=/app/data/medikagami.db
ENABLE_DEMO_LOGIN=${ENABLE_DEMO_LOGIN}
DEMO_USER_PASSWORD=MediKagami2026!
DEMO_DAILY_AI_LIMIT=30
USER_DAILY_AI_LIMIT=${USER_DAILY_AI_LIMIT}
DAILY_REQUEST_LIMIT=${DAILY_REQUEST_LIMIT}
RATE_LIMIT_PER_MINUTE=6
CHAT_RATE_LIMIT_PER_MINUTE=20
TRUST_PROXY=false
COOKIE_SECURE=
ASSET_BASE_URL=${ASSET_BASE_URL}
APP_PORT=${APP_PORT}
EOF

echo ""
echo "[完成] 已生成 $SCRIPT_DIR/.env"
echo "接下来请运行: ./start.sh docker"

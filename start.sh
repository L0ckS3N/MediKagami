#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

MODE="${1:-}"

if [ -z "$MODE" ]; then
  echo "============================================================"
  echo "   食药明鉴 · MediKagami  Linux/macOS 快速启动台"
  echo "============================================================"
  echo "  1) Docker Compose 一键部署启动 [UCloud 云服务器推荐]"
  echo "  2) 本地开发模式 (npm run dev)"
  echo "  3) 本地生产模式 (npm run build && npm run start)"
  echo "  4) 查看 Docker 运行日志"
  echo "  5) 停止 Docker 服务"
  echo "  6) 运行配置向导 (./setup.sh)"
  echo "============================================================"
  read -r -p "请选择操作 [1]: " CHOICE
  CHOICE="${CHOICE:-1}"
  case "$CHOICE" in
    1) MODE="docker" ;;
    2) MODE="dev" ;;
    3) MODE="prod" ;;
    4) MODE="logs" ;;
    5) MODE="stop" ;;
    6) MODE="setup" ;;
    *) MODE="docker" ;;
  esac
fi

mkdir -p "$SCRIPT_DIR/data"

case "$MODE" in
  setup)
    exec bash "$SCRIPT_DIR/setup.sh"
    ;;

  logs)
    exec docker compose logs -f --tail=100
    ;;

  stop)
    docker compose down
    echo "[完成] 容器已停止（./data 中的 SQLite 数据库已保留）。"
    exit 0
    ;;

  docker)
    if ! command -v docker >/dev/null 2>&1; then
      echo "[错误] 未检测到 docker，请先在服务器安装 Docker 与 docker compose 插件。"
      exit 1
    fi

    if [ ! -f "$SCRIPT_DIR/.env" ]; then
      echo "[提示] 未检测到 .env，先复制默认模板（可随时运行 ./setup.sh 配置真实模型 Key）。"
      cp "$SCRIPT_DIR/.env.example" "$SCRIPT_DIR/.env"
    fi

    APP_PORT="$(grep -E '^APP_PORT=' "$SCRIPT_DIR/.env" 2>/dev/null | cut -d '=' -f2 || true)"
    APP_PORT="${APP_PORT:-3000}"

    # 确保 Linux 宿主机 ./data 挂载目录对容器内 nextjs (uid 1001 / gid 1001) 可写，避免 SQLite 报 EACCES / SQLITE_CANTOPEN
    if [ "$(uname -s)" = "Linux" ]; then
      if [ "$(id -u)" -eq 0 ]; then
        chown -R 1001:1001 "$SCRIPT_DIR/data"
      else
        chmod a+rwx "$SCRIPT_DIR/data" 2>/dev/null || true
        chmod -R a+rwX "$SCRIPT_DIR/data" 2>/dev/null || true
        DATA_OWNER_UID="$(stat -c '%u' "$SCRIPT_DIR/data" 2>/dev/null || echo "")"
        DATA_PERM_OCT="$(stat -c '%a' "$SCRIPT_DIR/data" 2>/dev/null || echo "")"
        if [ "$DATA_OWNER_UID" != "1001" ]; then
          case "$DATA_PERM_OCT" in
            *7) ;;
            *)
              echo "[警告] $SCRIPT_DIR/data 当前可能无法被容器内 uid 1001 写入，请执行：sudo chown -R 1001:1001 \"$SCRIPT_DIR/data\""
              ;;
          esac
        fi
      fi
    fi

    echo "正在构建并后台启动 MediKagami Docker 容器..."
    docker compose up -d --build

    echo "等待服务就绪并执行健康自检..."
    for i in $(seq 1 20); do
      if curl -fsS "http://127.0.0.1:${APP_PORT}/api/health" >/dev/null 2>&1; then
        echo ""
        echo "[成功] 食药明鉴 · MediKagami 已上线！"
        echo "  首页     : http://127.0.0.1:${APP_PORT}"
        echo "  工作台   : http://127.0.0.1:${APP_PORT}/workbench"
        echo "  健康自检 : http://127.0.0.1:${APP_PORT}/api/health"
        echo "  MCP 端点 : http://127.0.0.1:${APP_PORT}/api/mcp"
        exit 0
      fi
      sleep 1
    done

    echo "[提示] 容器已启动但健康检查尚未返回 200，请运行 ./start.sh logs 查看日志。"
    exit 0
    ;;

  dev|prod)
    if ! command -v node >/dev/null 2>&1; then
      echo "[错误] 未检测到 Node.js，请先安装 Node.js 22.5+ / 24 或改用 ./start.sh docker。"
      exit 1
    fi

    if [ ! -d "$SCRIPT_DIR/node_modules" ]; then
      echo "[首次启动] 正在执行 npm install ..."
      npm install
    fi

    if [ ! -f "$SCRIPT_DIR/.env.local" ]; then
      node "$SCRIPT_DIR/scripts/setup.mjs" --defaults
    fi

    if [ "$MODE" = "prod" ]; then
      npm run build
      exec npm run start
    else
      exec npm run dev
    fi
    ;;

  *)
    echo "用法: ./start.sh [docker|dev|prod|logs|stop|setup]"
    exit 1
    ;;
esac

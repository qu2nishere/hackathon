#!/usr/bin/env bash
# Cài agent skills cho dự án ScamShield (macOS / Linux)
# Danh sách lấy từ agent/hackathon_skills.md mục 1A, 1B.
# Đã kiểm thử 12/12/2026 trên repo sạch: 19/19 skill cài thành công.
#
# Cách dùng (từ bất kỳ đâu):
#   bash agent/hackathon.sh          # chỉ skill bắt buộc
#   bash agent/hackathon.sh --all    # bắt buộc + tùy chọn

set -u
cd "$(dirname "$0")/.." || exit 1   # luôn chạy tại thư mục gốc repo

if ! command -v npx >/dev/null 2>&1; then
  echo "❌ Không tìm thấy npx. Cài Node.js 18+ tại https://nodejs.org rồi chạy lại."
  exit 1
fi

REQUIRED=(
  # Bộ nhớ tiến độ
  "mattpocock/skills@handoff"
  # Chuỗi Superpowers: plan → thực thi → TDD → debug → review → nghiệm thu → đóng nhánh
  # (executing-plans gọi tới các skill và script trong subagent-driven-development,
  #  using-git-worktrees, finishing-a-development-branch, requesting-code-review)
  "obra/superpowers --skill writing-plans"
  "obra/superpowers --skill executing-plans"
  "obra/superpowers --skill subagent-driven-development"
  "obra/superpowers --skill using-git-worktrees"
  "obra/superpowers --skill finishing-a-development-branch"
  "obra/superpowers --skill requesting-code-review"
  "obra/superpowers --skill test-driven-development"
  "obra/superpowers --skill systematic-debugging"
  "obra/superpowers --skill verification-before-completion"
  # Chống code thừa · UI · bảo mật
  "https://github.com/dietrichgebert/ponytail --skill ponytail"
  "anthropics/skills@frontend-design"
  "addyosmani/agent-skills --skill security-and-hardening"
)

OPTIONAL=(
  # to-tickets cần setup-matt-pocock-skills để cấu hình nơi lưu ticket
  "mattpocock/skills@setup-matt-pocock-skills"
  "mattpocock/skills@to-tickets"
  "addyosmani/agent-skills --skill api-and-interface-design"
  "addyosmani/agent-skills --skill code-review-and-quality"
  "addyosmani/agent-skills --skill git-workflow-and-versioning"
  "jeffallan/claude-skills@devops-engineer"
)

ok=0
failed=()

install() {
  echo ""
  echo "==> npx skills add $1 -y"
  # shellcheck disable=SC2086  # cố ý tách từ: "$1" chứa cả repo lẫn --skill <tên>
  if npx -y skills add $1 -y; then
    ok=$((ok + 1))
  else
    failed+=("$1")
  fi
}

echo "📦 Cài skill BẮT BUỘC (${#REQUIRED[@]})"
for s in "${REQUIRED[@]}"; do install "$s"; done

if [[ "${1:-}" == "--all" ]]; then
  echo ""
  echo "📦 Cài skill TÙY CHỌN (${#OPTIONAL[@]})"
  for s in "${OPTIONAL[@]}"; do install "$s"; done
fi

echo ""
echo "=============================="
echo "✅ Thành công: $ok"
if ((${#failed[@]})); then
  echo "❌ Thất bại: ${#failed[@]}"
  for f in "${failed[@]}"; do echo "   - $f"; done
  echo "   Kiểm tra bằng: npx skills add <owner/repo> --list"
fi
echo "=============================="
npx -y skills list || true
echo ""
echo "👉 Skill chỉ cài trên máy này (đã nằm trong .gitignore). Đồng đội tự chạy script này trên máy của họ."

((${#failed[@]} == 0))

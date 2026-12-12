@echo off
REM Cai agent skills cho du an ScamShield (Windows)
REM Danh sach lay tu agent\hackathon_skills.md muc 1A, 1B.
REM
REM Cach dung:
REM   agent\hackathon.bat          -> chi skill bat buoc
REM   agent\hackathon.bat --all    -> bat buoc + tuy chon
REM   (hoac double-click file nay de cai skill bat buoc)

setlocal EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0.."

where npx >nul 2>nul
if errorlevel 1 (
  echo [LOI] Khong tim thay npx. Cai Node.js 18+ tai https://nodejs.org roi chay lai.
  pause
  exit /b 1
)

set OK=0
set FAILCOUNT=0
set "FAILED="

echo === Cai skill BAT BUOC (13) ===
call :install "mattpocock/skills@handoff"
call :install "obra/superpowers --skill writing-plans"
call :install "obra/superpowers --skill executing-plans"
call :install "obra/superpowers --skill subagent-driven-development"
call :install "obra/superpowers --skill using-git-worktrees"
call :install "obra/superpowers --skill finishing-a-development-branch"
call :install "obra/superpowers --skill requesting-code-review"
call :install "obra/superpowers --skill test-driven-development"
call :install "obra/superpowers --skill systematic-debugging"
call :install "obra/superpowers --skill verification-before-completion"
call :install "https://github.com/dietrichgebert/ponytail --skill ponytail"
call :install "anthropics/skills@frontend-design"
call :install "addyosmani/agent-skills --skill security-and-hardening"

if /i "%~1"=="--all" (
  echo.
  echo === Cai skill TUY CHON (6^) ===
  call :install "mattpocock/skills@setup-matt-pocock-skills"
  call :install "mattpocock/skills@to-tickets"
  call :install "addyosmani/agent-skills --skill api-and-interface-design"
  call :install "addyosmani/agent-skills --skill code-review-and-quality"
  call :install "addyosmani/agent-skills --skill git-workflow-and-versioning"
  call :install "jeffallan/claude-skills@devops-engineer"
)

echo.
echo ==============================
echo Thanh cong: !OK!
if !FAILCOUNT! gtr 0 (
  echo That bai: !FAILCOUNT!
  echo !FAILED!
  echo Kiem tra bang: npx skills add ^<owner/repo^> --list
)
echo ==============================
call npx -y skills list
echo.
echo Skill chi cai tren may nay (da nam trong .gitignore). Dong doi tu chay script nay tren may cua ho.
pause
if !FAILCOUNT! gtr 0 exit /b 1
exit /b 0

:install
echo.
echo ==^> npx skills add %~1 -y
call npx -y skills add %~1 -y
if errorlevel 1 (
  set /a FAILCOUNT+=1
  set "FAILED=!FAILED! [%~1]"
) else (
  set /a OK+=1
)
exit /b 0

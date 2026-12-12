@echo off
setlocal EnableExtensions
REM ScamShield server - cai dat, tai model va chay (Windows). Chay lai bao nhieu lan cung duoc.
REM   run\run_server.bat             cai thu vien + tai model + chay server
REM   run\run_server.bat --no-pull   bo qua buoc tai model
REM   run\run_server.bat --setup     chi cai + tai model, khong chay server
REM   run\run_server.bat --ocr       cai them OCR (PyTorch CPU, EasyOCR, VietOCR) de doc chu trong anh
REM   Doi cong: chay lenh  set PORT=9000  truoc, mac dinh 8000
REM Script nam o run\, server o ..\server
cd /d "%~dp0..\server"
if errorlevel 1 (
  echo [LOI] Khong tim thay thu muc server canh thu muc run.
  pause
  exit /b 1
)

set "PULL=1"
set "RUN=1"
set "OCR=0"
:parse_args
if "%~1"=="" goto args_done
if /i "%~1"=="--no-pull" (
  set "PULL=0"
) else if /i "%~1"=="--setup" (
  set "RUN=0"
) else if /i "%~1"=="--ocr" (
  set "OCR=1"
) else (
  echo Tham so khong hop le: %~1
  exit /b 2
)
shift
goto parse_args
:args_done

if not defined PORT set "PORT=8000"
REM Tranh treo khi tai tu Hugging Face tren Windows, va in tieng Viet dung ma UTF-8
set "HF_HUB_DISABLE_XET=1"
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
set "VPY=.venv\Scripts\python.exe"

if exist "%VPY%" (
  echo [1/4] Dung moi truong ao .venv co san
  goto check_venv
)
echo [1/4] Tao moi truong ao .venv ...
set "PY="
for %%V in (3.12 3.11 3.13) do (
  if not defined PY (
    py -%%V -c "import sys" >nul 2>&1 && set "PY=py -%%V"
  )
)
if not defined PY (
  python -c "import sys; sys.exit(sys.version_info < (3, 11))" >nul 2>&1 && set "PY=python"
)
if not defined PY goto no_python
%PY% -m venv .venv
if errorlevel 1 goto fail

:check_venv
"%VPY%" -c "import sys; sys.exit(sys.version_info < (3, 11))"
if errorlevel 1 (
  echo [LOI] .venv dang dung Python cu hon 3.11. Xoa thu muc server\.venv roi chay lai.
  goto fail
)

echo [2/4] Cai thu vien - requirements.txt ...
"%VPY%" -m pip install -q --upgrade pip
"%VPY%" -m pip install -r requirements.txt
if errorlevel 1 goto fail
if "%OCR%"=="1" (
  echo       Cai OCR: PyTorch CPU + EasyOCR + VietOCR - lan dau mat vai phut ...
  "%VPY%" -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
  if errorlevel 1 goto fail
  "%VPY%" -m pip install -r requirements-ocr.txt
  if errorlevel 1 goto fail
  "%VPY%" -m pip install --no-deps vietocr==0.3.13
  if errorlevel 1 goto fail
  if not exist "models\vietocr\weights.pth" "%VPY%" scripts\download_vietocr.py
)
if exist ".env" (
  echo       Giu nguyen .env hien co
) else (
  copy /y ".env.example" ".env" >nul
  echo       Da tao .env tu .env.example
)

if "%PULL%"=="1" (
  echo [3/4] Tai model tu Hugging Face - HF_MODEL_REPO / HF_MODEL_REVISION trong .env ...
  "%VPY%" scripts\pull_model.py
  if errorlevel 1 echo [CANH BAO] Khong tai duoc model - server dung file co san trong models\ hoac chay che do rules-only.
) else (
  echo [3/4] Bo qua tai model --no-pull
)

if "%RUN%"=="0" (
  echo Xong. Chay server: run\run_server.bat --no-pull
  goto done
)
netstat -ano | findstr /r /c:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  echo [LOI] Cong %PORT% dang co chuong trinh khac dung - thuong la server cu van dang chay.
  echo       Tat server cu bang Ctrl+C o cua so do, hoac dat set PORT=8001 roi chay lai.
  goto fail
)
echo [4/4] Server chay tai http://localhost:%PORT%   kiem tra: http://localhost:%PORT%/health   Ctrl+C de dung
"%VPY%" -m uvicorn app.main:app --reload --port %PORT%
goto done

:no_python
echo [LOI] Can Python 3.11 tro len. Tai tai https://www.python.org/downloads/ va tick "Add python.exe to PATH".
:fail
echo.
echo [LOI] Da dung lai. Xem thong bao phia tren.
pause
exit /b 1

:done
endlocal

@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if exist tonik-image.tar (
  docker load -i tonik-image.tar
) else (
  if not exist Dockerfile cd ..
  docker build -t tonik-mvp:2.0 .
)
if errorlevel 1 goto failed
docker run --rm --init -p 127.0.0.1:3030:3030 tonik-mvp:2.0
if not errorlevel 1 exit /b 0
:failed
echo Check Docker Desktop and make sure port 3030 is free.
pause
exit /b 1

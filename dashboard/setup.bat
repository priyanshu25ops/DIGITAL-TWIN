@echo off
echo ===================================================
echo Setting up Dashboard Layer (Next.js)
echo ===================================================

echo Installing Node.js packages...
call npm install
if %errorlevel% neq 0 (
    echo npm install failed! Please check Node.js installation.
    exit /b %errorlevel%
)

echo.
echo ===================================================
echo [SUCCESS] Next.js Dashboard setup complete.
echo.
echo Command to run:
echo    npm run dash:start
echo ===================================================

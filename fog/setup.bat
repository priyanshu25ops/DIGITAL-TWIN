@echo off
echo ===================================================
echo Setting up Fog Layer for Smart Agriculture System
echo ===================================================

echo Installing Node.js TypeScript dependencies...
call npm install
if %errorlevel% neq 0 (
    echo npm install failed! Please ensure Node.js is installed.
    exit /b %errorlevel%
)

echo Creating Python virtual environment for YOLOv8 Vision service...
python -m venv venv_vision
if %errorlevel% neq 0 (
    echo Python venv creation failed!
    exit /b %errorlevel%
)

echo Activating virtual environment and installing PyTorch/YOLOv8...
call venv_vision\Scripts\activate
python -m pip install --upgrade pip
pip install flask opencv-python numpy ultralytics requests
if %errorlevel% neq 0 (
    echo Python dependencies installation failed!
    exit /b %errorlevel%
)

echo.
echo ===================================================
echo [SUCCESS] Fog Gateway and YOLOv8 Vision Service setup complete.
echo.
echo Commands to run:
echo    Start Gateway:        npm run fog:start
echo    Start YOLOv8 Service:  npm run fog:vision
echo ===================================================

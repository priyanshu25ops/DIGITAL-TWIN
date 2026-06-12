@echo off
echo ===================================================
echo Setting up 5G Network Simulator Layer
echo ===================================================

echo Creating Python virtual environment...
python -m venv venv_netsim
if %errorlevel% neq 0 (
    echo Python venv creation failed!
    exit /b %errorlevel%
)

echo Activating virtual environment and installing dependencies...
call venv_netsim\Scripts\activate
python -m pip install --upgrade pip
pip install flask requests prometheus-client
if %errorlevel% neq 0 (
    echo Python dependencies installation failed!
    exit /b %errorlevel%
)

echo.
echo ===================================================
echo [SUCCESS] 5G Network Simulator setup complete.
echo.
echo Command to run:
echo    npm run netsim:start
echo ===================================================

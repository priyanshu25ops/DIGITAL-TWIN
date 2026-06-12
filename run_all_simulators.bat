@echo off
echo ====================================================================
echo    STARTING ALL SERVICES (DOCKER-FREE ARCHITECTURE)
echo ====================================================================

echo [1/9] Starting Mock MQTT Broker on Port 1883...
start "Mock MQTT Broker" cmd /k "python mock_mqtt_broker.py"

echo [2/9] Starting 5G Network Simulator on Port 5002...
start "5G Network Simulator" cmd /k "cd network_simulator && call venv_netsim\Scripts\activate && python sim.py"

echo [3/9] Starting Fog YOLOv8 Service on Port 5003...
start "Fog YOLOv8 Vision" cmd /k "cd fog && call venv_vision\Scripts\activate && python vision/service.py"

echo [4/9] Starting Cloud ML FastAPI Service on Port 8000...
start "Cloud ML Service" cmd /k "cd cloud && call venv_ml\Scripts\activate && python ml/ml_service.py"

echo [5/9] Starting Fog Gateway Node on Port 5001...
start "Fog Gateway" cmd /k "cd fog && npm run dev"

echo [6/9] Starting Cloud API Backend on Port 5000...
start "Cloud API Backend" cmd /k "cd cloud && npm run dev"

echo [7/9] Starting Next.js Dashboard on Port 3005...
start "Next.js Dashboard" cmd /k "cd dashboard && npm run dev"

echo [8/9] Starting Mock Grafana Console on Port 4000...
start "Mock Grafana Console" cmd /k "node mock_grafana.js"

echo Waiting 5 seconds for backend initialization...
timeout /t 5 >nul

echo [9/9] Starting ESP32 Edge Device Simulator...
start "ESP32 Simulator" cmd /k "cd edge && call venv\Scripts\activate && python virtual_edge.py"

echo ====================================================================
echo    [SUCCESS] ALL SERVICES LAUNCHED IN SEPARATE WINDOWS!
echo.
echo    Next.js Precision Dashboard:  http://localhost:3005
echo    Grafana Console Metrics:       http://localhost:4000
echo ====================================================================

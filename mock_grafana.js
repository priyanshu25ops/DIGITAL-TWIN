const http = require('http');

const PORT = 4000;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Grafana - 5G Smart Agri Monitor</title>
    <!-- Tailwind CSS -->
    <script src="https://cdn.tailwindcss.com"></script>
    <!-- Google Fonts -->
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
    <!-- Chart.js -->
    <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
    <!-- Lucide Icons -->
    <script src="https://unpkg.com/lucide@latest"></script>
    <style>
        body {
            font-family: 'Inter', sans-serif;
        }
        .mono {
            font-family: 'JetBrains Mono', monospace;
        }
        /* Custom scrollbar */
        ::-webkit-scrollbar {
            width: 6px;
            height: 6px;
        }
        ::-webkit-scrollbar-track {
            background: #0d0e12;
        }
        ::-webkit-scrollbar-thumb {
            background: #262930;
            border-radius: 3px;
        }
        ::-webkit-scrollbar-thumb:hover {
            background: #f97316;
        }
    </style>
</head>
<body class="bg-[#0b0c10] text-[#d8d9da] min-h-screen flex flex-col">

    <!-- Navbar -->
    <nav class="bg-[#161920] border-b border-[#22252d] px-6 py-3 flex items-center justify-between shadow-lg">
        <div class="flex items-center gap-3">
            <!-- Grafana Logo -->
            <div class="flex items-center gap-1.5 bg-gradient-to-br from-orange-500 to-amber-600 p-2 rounded-lg text-white font-extrabold shadow-md shadow-orange-500/20">
                <span class="text-lg tracking-widest leading-none font-mono">G</span>
            </div>
            <div>
                <div class="flex items-center gap-2">
                    <span class="text-white font-bold tracking-tight text-lg">Grafana</span>
                    <span class="bg-[#2a2f3a] text-orange-400 text-[10px] px-2 py-0.5 rounded font-semibold border border-orange-500/20">5G AGRI EDITION</span>
                </div>
                <p class="text-xs text-slate-400">gNodeB Latency & Cloud Ingestion Console</p>
            </div>
        </div>
        <div class="flex items-center gap-4">
            <div class="flex items-center gap-2 bg-[#1b1e26] border border-[#2a2e39] px-3.5 py-1.5 rounded-lg text-xs font-mono">
                <span class="relative flex h-2 w-2">
                    <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                <span class="text-slate-400">REFRESHING LIVE</span>
            </div>
            <div class="text-xs text-slate-500">
                Dashboard ID: <span class="mono text-slate-400">smart-agri-twin-01</span>
            </div>
        </div>
    </nav>

    <!-- Main Grid -->
    <main class="flex-1 p-6 grid grid-cols-1 lg:grid-cols-4 gap-6">

        <!-- Left Column: Metrics & 5G Stats -->
        <div class="lg:col-span-1 space-y-6">
            <!-- 5G Base Station Performance Panel -->
            <div class="bg-[#161920] border border-[#22252d] rounded-lg p-4 shadow-xl">
                <div class="flex items-center justify-between border-b border-[#22252d] pb-2 mb-4">
                    <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                        <i data-lucide="antenna" class="h-4.5 w-4.5 text-orange-500"></i> 5G Link Status
                    </h3>
                    <span class="text-[10px] text-slate-500 font-mono">gNodeB Proxy</span>
                </div>
                
                <div class="space-y-4">
                    <!-- Distance -->
                    <div>
                        <div class="flex justify-between text-xs text-slate-400 mb-1">
                            <span>Device Distance</span>
                            <span id="ue-distance" class="mono text-white">350m</span>
                        </div>
                        <div class="w-full bg-[#20232b] h-2 rounded-full overflow-hidden">
                            <div id="distance-bar" class="h-full bg-orange-500" style="width: 17%"></div>
                        </div>
                    </div>
                    
                    <!-- SINR -->
                    <div>
                        <div class="flex justify-between text-xs text-slate-400 mb-1">
                            <span>SINR</span>
                            <span id="sinr-val" class="mono text-emerald-400">14.5 dB</span>
                        </div>
                        <div class="w-full bg-[#20232b] h-2 rounded-full overflow-hidden">
                            <div id="sinr-bar" class="h-full bg-emerald-500" style="width: 75%"></div>
                        </div>
                    </div>

                    <!-- Throughput -->
                    <div class="bg-[#101217] border border-[#1b1e25] p-3 rounded-lg flex items-center justify-between">
                        <div>
                            <p class="text-[10px] text-slate-500">5G CAPACITY</p>
                            <p id="throughput-val" class="text-lg font-bold text-white tracking-tight">24.2 Mbps</p>
                        </div>
                        <i data-lucide="zap" class="h-6 w-6 text-yellow-500"></i>
                    </div>
                </div>
            </div>

            <!-- Edge Autopilot & Relay Panel -->
            <div class="bg-[#161920] border border-[#22252d] rounded-lg p-4 shadow-xl">
                <div class="flex items-center justify-between border-b border-[#22252d] pb-2 mb-4">
                    <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                        <i data-lucide="cpu" class="h-4.5 w-4.5 text-orange-500"></i> ESP32 Actuators
                    </h3>
                    <span class="text-[10px] text-slate-500 font-mono">Autopilot</span>
                </div>

                <div class="grid grid-cols-2 gap-3">
                    <div class="bg-[#101217] border border-[#1b1e25] p-3 rounded-lg text-center">
                        <p class="text-[10px] text-slate-500 mb-1">IRRIGATION PUMP</p>
                        <span id="pump-badge" class="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400">OFF</span>
                    </div>
                    <div class="bg-[#101217] border border-[#1b1e25] p-3 rounded-lg text-center">
                        <p class="text-[10px] text-slate-500 mb-1">FLOW RATE</p>
                        <span id="flow-rate-val" class="mono text-white font-bold text-sm">0.0 L/m</span>
                    </div>
                    <div class="bg-[#101217] border border-[#1b1e25] p-3 rounded-lg text-center col-span-2">
                        <p class="text-[10px] text-slate-500 mb-1">TOTAL WATER CONSUMPTION</p>
                        <span id="water-used-val" class="mono text-sky-400 font-extrabold text-base">12.50 Liters</span>
                    </div>
                </div>
            </div>

            <!-- ML Predictions Panel -->
            <div class="bg-[#161920] border border-[#22252d] rounded-lg p-4 shadow-xl">
                <div class="flex items-center justify-between border-b border-[#22252d] pb-2 mb-4">
                    <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                        <i data-lucide="brain" class="h-4.5 w-4.5 text-orange-500"></i> Scikit-Learn Twin ML
                    </h3>
                    <span class="text-[10px] text-slate-500 font-mono">Inference</span>
                </div>

                <div class="space-y-3 text-xs">
                    <div class="flex justify-between items-center bg-[#101217] p-2 rounded border border-[#1b1e25]">
                        <span class="text-slate-400">Yield Forecast:</span>
                        <span id="ml-yield" class="mono font-bold text-orange-400">4,120 kg/ha</span>
                    </div>
                    <div class="flex justify-between items-center bg-[#101217] p-2 rounded border border-[#1b1e25]">
                        <span class="text-slate-400">Pathogen Risk:</span>
                        <span id="ml-risk" class="mono font-bold text-emerald-400">12.5%</span>
                    </div>
                </div>
            </div>
        </div>

        <!-- Center Column: Graphs & Digital Twin -->
        <div class="lg:col-span-2 space-y-6 flex flex-col justify-between">
            <!-- Soil Moisture Graph Panel -->
            <div class="bg-[#161920] border border-[#22252d] rounded-lg p-4 shadow-xl flex-1 flex flex-col justify-between">
                <div class="flex items-center justify-between border-b border-[#22252d] pb-2 mb-4">
                    <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                        <i data-lucide="trending-up" class="h-4.5 w-4.5 text-orange-500"></i> Soil Moisture & Climate Telemetry
                    </h3>
                    <span class="text-[10px] text-slate-500 font-mono">Grafana Graph Panel</span>
                </div>
                <div class="relative w-full h-[320px] flex-grow flex items-center justify-center">
                    <canvas id="telemetryChart"></canvas>
                </div>
            </div>

            <!-- Quick Stats -->
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div class="bg-[#161920] border border-[#22252d] p-4 rounded-lg flex items-center justify-between">
                    <div>
                        <p class="text-[10px] text-slate-500 font-bold uppercase">Average Temp</p>
                        <p id="avg-temp-stat" class="text-2xl font-extrabold text-white tracking-tight mt-0.5">27.5°C</p>
                    </div>
                    <i data-lucide="thermometer" class="h-8 w-8 text-orange-400"></i>
                </div>
                <div class="bg-[#161920] border border-[#22252d] p-4 rounded-lg flex items-center justify-between">
                    <div>
                        <p class="text-[10px] text-slate-500 font-bold uppercase">Avg Humidity</p>
                        <p id="avg-humid-stat" class="text-2xl font-extrabold text-white tracking-tight mt-0.5">62.0%</p>
                    </div>
                    <i data-lucide="wind" class="h-8 w-8 text-teal-400"></i>
                </div>
                <div class="bg-[#161920] border border-[#22252d] p-4 rounded-lg flex items-center justify-between">
                    <div>
                        <p class="text-[10px] text-slate-500 font-bold uppercase">Twin Health</p>
                        <p id="twin-health-stat" class="text-2xl font-extrabold text-white tracking-tight mt-0.5">95.0%</p>
                    </div>
                    <i data-lucide="heart" class="h-8 w-8 text-rose-500"></i>
                </div>
            </div>
        </div>

        <!-- Right Column: Live Logs Stream -->
        <div class="lg:col-span-1 flex flex-col">
            <div class="bg-[#161920] border border-[#22252d] rounded-lg p-4 shadow-xl flex-1 flex flex-col">
                <div class="flex items-center justify-between border-b border-[#22252d] pb-2 mb-4">
                    <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                        <i data-lucide="terminal" class="h-4.5 w-4.5 text-orange-500"></i> Architecture Logs Stream
                    </h3>
                    <span class="text-[10px] text-slate-500 font-mono">Grafana Loki Mock</span>
                </div>
                <!-- Console container -->
                <div id="loki-console" class="flex-1 bg-[#0d0e12] border border-[#22252d] p-3 rounded-lg overflow-y-auto font-mono text-[11px] text-slate-300 space-y-2 h-[450px]">
                    <div class="text-slate-500 text-center py-20">Awaiting system_logs telemetry...</div>
                </div>
            </div>
        </div>

    </main>

    <!-- Footer -->
    <footer class="bg-[#0f1115] border-t border-[#1d1f26] px-6 py-2.5 flex items-center justify-between text-xs text-slate-500">
        <div>
            Active Host: <span class="mono text-slate-400">127.0.0.1</span> | Architecture Mode: <span class="text-orange-400 font-semibold uppercase">Docker-Free Mock Cache</span>
        </div>
        <div>
            Grafana v10.2.1 Core replica
        </div>
    </footer>

    <script>
        // Initialize Lucide Icons
        lucide.createIcons();

        // Chart setup
        const ctx = document.getElementById('telemetryChart').getContext('2d');
        const telemetryChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: [],
                datasets: [
                    {
                        label: 'Soil Moisture (%)',
                        data: [],
                        borderColor: '#0ea5e9',
                        backgroundColor: 'rgba(14, 165, 233, 0.05)',
                        borderWidth: 2,
                        fill: true,
                        tension: 0.3,
                        pointRadius: 0
                    },
                    {
                        label: 'Temperature (°C)',
                        data: [],
                        borderColor: '#f97316',
                        backgroundColor: 'transparent',
                        borderWidth: 1.5,
                        tension: 0.3,
                        pointRadius: 0
                    },
                    {
                        label: 'Humidity (%)',
                        data: [],
                        borderColor: '#14b8a6',
                        backgroundColor: 'transparent',
                        borderWidth: 1,
                        tension: 0.3,
                        pointRadius: 0
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        labels: {
                            color: '#94a3b8',
                            font: { size: 10 }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: '#22252d' },
                        ticks: { color: '#64748b', font: { size: 9 } }
                    },
                    y: {
                        grid: { color: '#22252d' },
                        ticks: { color: '#64748b', font: { size: 9 } }
                    }
                }
            }
        });

        // Data polling loop
        async function pollData() {
            try {
                // 1. Fetch system logs
                const logsRes = await fetch("http://127.0.0.1:5000/api/v1/logs");
                const logsData = await logsRes.json();
                if (Array.isArray(logsData)) {
                    const consoleEl = document.getElementById('loki-console');
                    consoleEl.innerHTML = '';
                    
                    logsData.slice(0, 40).forEach(log => {
                        let serviceColor = 'text-blue-400';
                        if (log.service_name === 'Cloud') serviceColor = 'text-emerald-400';
                        else if (log.service_name === 'ML') serviceColor = 'text-purple-400';
                        else if (log.service_name === 'Fog_Vision') serviceColor = 'text-yellow-400';

                        let levelColor = 'text-slate-500';
                        if (log.level === 'CRITICAL') levelColor = 'text-red-500 font-bold';
                        else if (log.level === 'WARNING') levelColor = 'text-yellow-500 font-semibold';

                        const timeStr = new Date(log.timestamp).toLocaleTimeString();
                        
                        const logRow = document.createElement('div');
                        logRow.className = 'border-b border-[#16181f] pb-1 flex flex-col gap-0.5';
                        
                        let metadataStr = '';
                        if (log.traffic_class) {
                            metadataStr = ' <span class="text-[9px] text-slate-500">[QoS: ' + log.traffic_class + ' | ' + Math.round(log.network_latency_sec * 1000) + 'ms]</span>';
                        }

                        logRow.innerHTML = '<div>' +
                            '<span class="text-slate-600">[' + timeStr + ']</span> ' +
                            '<span class="' + serviceColor + '">[' + log.service_name + ']</span> ' +
                            '<span class="' + levelColor + '">' + log.level + '</span>' +
                            '<span class="text-slate-300 ml-1">' + log.message + '</span>' +
                            metadataStr +
                            '</div>';
                        
                        consoleEl.appendChild(logRow);
                    });
                }

                // 2. Fetch telemetry history
                const telRes = await fetch("http://127.0.0.1:5000/api/v1/telemetry");
                const telData = await telRes.json();
                if (Array.isArray(telData) && telData.length > 0) {
                    const latest = telData[telData.length - 1];
                    
                    // Update stats
                    document.getElementById('avg-temp-stat').innerText = latest.temperature.toFixed(1) + '°C';
                    document.getElementById('avg-humid-stat').innerText = latest.humidity.toFixed(1) + '%';
                    
                    const badge = document.getElementById('pump-badge');
                    if (latest.pump_status) {
                        badge.innerText = 'RUNNING';
                        badge.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-sky-950/60 border border-sky-500/50 text-sky-400 animate-pulse';
                    } else {
                        badge.innerText = 'STANDBY';
                        badge.className = 'px-2 py-0.5 rounded text-[10px] font-bold bg-slate-950 border border-slate-800 text-slate-500';
                    }
                    
                    document.getElementById('flow-rate-val').innerText = latest.flow_rate.toFixed(1) + ' L/m';
                    document.getElementById('water-used-val').innerText = latest.total_water_used.toFixed(2) + ' Liters';

                    // Update chart
                    const chartLabels = telData.map(d => new Date(Number(d.timestamp)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
                    const chartMoisture = telData.map(d => d.soil_moisture);
                    const chartTemp = telData.map(d => d.temperature);
                    const chartHumid = telData.map(d => d.humidity);
                    
                    telemetryChart.data.labels = chartLabels;
                    telemetryChart.data.datasets[0].data = chartMoisture;
                    telemetryChart.data.datasets[1].data = chartTemp;
                    telemetryChart.data.datasets[2].data = chartHumid;
                    telemetryChart.update('none'); // silent update
                }

                // 3. Fetch Twin
                const twinRes = await fetch("http://127.0.0.1:5000/api/v1/twin");
                const twinData = await twinRes.json();
                if (twinData && !twinData.error) {
                    document.getElementById('twin-health-stat').innerText = twinData.simulated_health_score.toFixed(1) + '%';
                }

                // 4. Fetch Predictions
                const mlRes = await fetch("http://127.0.0.1:5000/api/v1/predictions");
                const mlData = await mlRes.json();
                if (mlData && !mlData.error) {
                    if (mlData.crop_yield_prediction) {
                        document.getElementById('ml-yield').innerText = Math.round(mlData.crop_yield_prediction).toLocaleString() + ' kg/ha';
                    }
                    if (mlData.predicted_disease_risk) {
                        document.getElementById('ml-risk').innerText = mlData.predicted_disease_risk.toFixed(1) + '%';
                        
                        const riskEl = document.getElementById('ml-risk');
                        if (mlData.predicted_disease_risk > 50) {
                            riskEl.className = 'mono font-bold text-red-400';
                        } else if (mlData.predicted_disease_risk > 25) {
                            riskEl.className = 'mono font-bold text-yellow-400';
                        } else {
                            riskEl.className = 'mono font-bold text-emerald-400';
                        }
                    }
                }

                // 5. Fetch 5G Simulator stats
                const simRes = await fetch("http://127.0.0.1:5002/health");
                const simData = await simRes.json();
                if (simData && !simData.error) {
                    const dist = simData.distance;
                    document.getElementById('ue-distance').innerText = dist + 'm';
                    document.getElementById('sinr-val').innerText = simData.sinr_db.toFixed(1) + ' dB';
                    
                    // Calc capacity capacity
                    const cap = Math.max(0.5, 24.2 - (dist - 350) / 150);
                    document.getElementById('throughput-val').innerText = cap.toFixed(1) + ' Mbps';

                    // Update UI bars
                    document.getElementById('distance-bar').style.width = Math.min(100, (dist / 2000) * 100) + '%';
                    
                    const sinrBar = document.getElementById('sinr-bar');
                    const sinrValEl = document.getElementById('sinr-val');
                    const sinrPercentage = Math.max(0, Math.min(100, ((simData.sinr_db + 15) / 45) * 100));
                    sinrBar.style.width = sinrPercentage + '%';
                    
                    if (simData.sinr_db < 0) {
                        sinrValEl.className = 'mono text-red-400';
                        sinrBar.className = 'h-full bg-red-500';
                    } else if (simData.sinr_db < 10) {
                        sinrValEl.className = 'mono text-yellow-400';
                        sinrBar.className = 'h-full bg-yellow-500';
                    } else {
                        sinrValEl.className = 'mono text-emerald-400';
                        sinrBar.className = 'h-full bg-emerald-500';
                    }
                }

            } catch (err) {
                console.warn("[GRAFANA MOCK ERROR] Backend offline/compiling...", err);
            }
        }

        // Loop execution
        pollData();
        setInterval(pollData, 3000);
    </script>
</body>
</html>`;

const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(html);
    } else {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
    }
});

server.listen(PORT, () => {
    console.log(`====================================================================`);
    console.log(`[MOCK GRAFANA] Replica Server running on http://127.0.0.1:4000`);
    console.log(`====================================================================`);
});

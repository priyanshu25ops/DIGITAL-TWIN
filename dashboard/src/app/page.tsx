"use client";

import React, { useState, useEffect, useRef } from "react";
import { 
  Activity, 
  Droplet, 
  Thermometer, 
  Wind, 
  Cpu, 
  Network, 
  ShieldAlert, 
  TrendingUp, 
  Sliders, 
  Power, 
  RotateCcw,
  RefreshCw,
  Terminal,
  Layers
} from "lucide-react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";

interface Telemetry {
  device_id: string;
  timestamp: number;
  soil_moisture: number;
  temperature: number;
  humidity: number;
  water_level: number;
  flow_rate: number;
  total_water_used: number;
  pump_status: boolean;
}

interface DigitalTwin {
  farm_id: string;
  crop_growth_stage: number;
  simulated_soil_moisture: number;
  simulated_health_score: number;
  calculated_evapotranspiration: number;
}

interface MLPredictions {
  crop_yield_prediction: number;
  recommended_irrigation_volume: number;
  predicted_disease_risk: number;
}

interface LogEntry {
  id: number;
  service_name: string;
  level: string;
  message: string;
  network_latency_sec: number | null;
  network_sinr_db: number | null;
  network_distance_meters: number | null;
  traffic_class: string | null;
  timestamp: string;
}

export default function Dashboard() {
  // States
  const [telemetry, setTelemetry] = useState<Telemetry>({
    device_id: "ESP32_Edge_Zone1",
    timestamp: Date.now(),
    soil_moisture: 32.0,
    temperature: 27.5,
    humidity: 62.0,
    water_level: 85.0,
    flow_rate: 0.0,
    total_water_used: 12.5,
    pump_status: false
  });
  
  const [chartData, setChartData] = useState<any[]>([]);
  
  const [digitalTwin, setDigitalTwin] = useState<DigitalTwin>({
    farm_id: "farm_zone1",
    crop_growth_stage: 1,
    simulated_soil_moisture: 32.0,
    simulated_health_score: 95.0,
    calculated_evapotranspiration: 3.2
  });

  const [mlPredictions, setMlPredictions] = useState<MLPredictions>({
    crop_yield_prediction: 4120.0,
    recommended_irrigation_volume: 245.0,
    predicted_disease_risk: 12.5
  });

  const [gNodeBDistance, setGNodeBDistance] = useState<number>(350);
  const [gNodeBSinr, setGNodeBSinr] = useState<number>(14.5);
  const [gNodeBThroughput, setGNodeBThroughput] = useState<number>(24.2);
  const [simulatedLatency, setSimulatedLatency] = useState<number>(0.025);

  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedAnimal, setSelectedAnimal] = useState<string>("cow");

  const ws = useRef<WebSocket | null>(null);

  // Fetch initial REST data
  const fetchData = async () => {
    try {
      // Telemetry history
      const telRes = await fetch("http://localhost:5000/api/v1/telemetry");
      const telData = await telRes.json();
      if (Array.isArray(telData) && telData.length > 0) {
        setTelemetry(telData[telData.length - 1]);
        setChartData(telData.map((d: any) => ({
          time: new Date(Number(d.timestamp)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          moisture: d.soil_moisture,
          temp: d.temperature,
          humid: d.humidity
        })));
      }

      // Digital Twin
      const twinRes = await fetch("http://localhost:5000/api/v1/twin");
      const twinData = await twinRes.json();
      if (twinData && !twinData.error) setDigitalTwin(twinData);

      // ML Predictions
      const mlRes = await fetch("http://localhost:5000/api/v1/predictions");
      const mlData = await mlRes.json();
      if (mlData && !mlData.error) setMlPredictions(mlData);

      // System Logs
      const logsRes = await fetch("http://localhost:5000/api/v1/logs");
      const logsData = await logsRes.json();
      if (Array.isArray(logsData)) setLogs(logsData);

      // 5G simulator stats
      const simRes = await fetch("http://localhost:5002/health");
      const simData = await simRes.json();
      if (simData && !simData.error) {
        setGNodeBDistance(simData.distance);
        setGNodeBSinr(simData.sinr_db);
      }

      setLoading(false);
    } catch (err) {
      console.warn("REST fetching failed, waiting for servers to start...", err);
    }
  };

  // Setup WebSocket connection
  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 4000); // Poll logs/telemetry backup

    const connectWebSocket = () => {
      ws.current = new WebSocket("ws://localhost:5000");

      ws.current.onopen = () => {
        console.log("[WS] Connected to Cloud WebSocket Server");
      };

      ws.current.onmessage = (event) => {
        const packet = JSON.parse(event.data);
        const { type, data } = packet;

        if (type === "telemetry_update") {
          setTelemetry(data);
          setChartData((prev) => {
            const next = [...prev, {
              time: new Date(Number(data.timestamp)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
              moisture: data.soil_moisture,
              temp: data.temperature,
              humid: data.humidity
            }];
            if (next.length > 20) next.shift(); // keep 20 ticks
            return next;
          });
        } 
        else if (type === "twin_update") {
          setDigitalTwin(data);
        } 
        else if (type === "ml_update") {
          setMlPredictions(data);
        } 
        else if (type === "alert_update") {
          setAlerts((prev) => [data, ...prev].slice(0, 10));
        } 
        else if (type === "intrusion_update") {
          setAlerts((prev) => [{
            message: `WARNING: Intrusion detected [${data.detected_class}]! Sprinkler activated.`,
            level: "CRITICAL",
            timestamp: data.timestamp
          }, ...prev].slice(0, 10));
        }
      };

      ws.current.onclose = () => {
        console.log("[WS] Disconnected, retrying connection in 5s...");
        setTimeout(connectWebSocket, 5000);
      };
    };

    connectWebSocket();

    return () => {
      if (ws.current) ws.current.close();
      clearInterval(interval);
    };
  }, []);

  // Set Pump Override command
  const handlePumpControl = async (turnOn: boolean) => {
    try {
      const res = await fetch("http://localhost:5000/api/v1/commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command: "set_pump",
          payload: { zone_id: "zone1", status: turnOn }
        })
      });
      const data = await res.json();
      console.log("[PUMP CONTROL CMD]", data);
      fetchData();
    } catch (err) {
      console.error("Pump control failed:", err);
    }
  };

  // Reset safety lock command
  const handleResetSafety = async () => {
    try {
      const res = await fetch("http://localhost:5000/api/v1/commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          command: "reset_safety",
          payload: { zone_id: "zone1" }
        })
      });
      const data = await res.json();
      console.log("[RESET SAFETY CMD]", data);
      fetchData();
    } catch (err) {
      console.error("Reset safety failed:", err);
    }
  };

  // Simulate 5G distance change
  const handleDistanceChange = async (distance: number) => {
    setGNodeBDistance(distance);
    try {
      const res = await fetch("http://localhost:5002/configure", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ distance })
      });
      const data = await res.json();
      if (data.config) {
        setGNodeBSinr(Math.round(25 - (distance / 60)));
      }
    } catch (err) {
      console.error("Failed to update 5G distance config:", err);
    }
  };

  // Simulate YOLOv8 Animal Intrusion
  const handleSimulateIntrusion = async () => {
    try {
      const res = await fetch("http://localhost:5003/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          animal: selectedAnimal,
          confidence: parseFloat((0.85 + Math.random() * 0.12).toFixed(2))
        })
      });
      const data = await res.json();
      console.log("[YOLO SIMULATION]", data);
      fetchData();
    } catch (err) {
      console.error("Failed to run YOLO intrusion simulation:", err);
    }
  };

  // Render dynamic growth stage of plant in twin representation
  const getTwinPlantHeight = (stage: number) => {
    // day 1 to 120 -> plant height: 10px to 80px
    return 15 + (stage / 120) * 65;
  };

  return (
    <div className="min-h-screen bg-slate-950 p-6 text-slate-100 selection:bg-emerald-500 selection:text-slate-950">
      
      {/* Header */}
      <header className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-center border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <Layers className="h-8 w-8 text-emerald-500" />
            <h1 className="text-3xl font-extrabold tracking-tight text-white">
              Green Horizon <span className="text-emerald-500 font-medium text-xl">Digital Twin Center</span>
            </h1>
          </div>
          <p className="text-slate-400 text-sm mt-1">
            Edge-Fog-Cloud Computing Platform with 5G Network Simulation & Deep Crop Analytics
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="bg-emerald-950/50 border border-emerald-800/80 px-3 py-1.5 rounded-lg flex items-center gap-2 text-xs font-semibold text-emerald-400">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            SYSTEM ONLINE
          </div>
          <button 
            onClick={fetchData} 
            className="bg-slate-800 hover:bg-slate-700 border border-slate-700 p-2 rounded-lg text-slate-300 hover:text-white transition"
            title="Refresh Data"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Real-time Telemetry & Autopilot Controls */}
        <div className="space-y-6 lg:col-span-2">
          
          {/* Telemetry Stats Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            
            {/* Soil Moisture */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-col justify-between relative overflow-hidden backdrop-blur-md">
              <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
                <span>SOIL MOISTURE</span>
                <Droplet className="h-4 w-4 text-sky-400" />
              </div>
              <div>
                <span className="text-3xl font-bold text-white">
                  {telemetry.soil_moisture.toFixed(1)}%
                </span>
                <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
                  <div 
                    className="h-full bg-sky-500 transition-all duration-500" 
                    style={{ width: `${telemetry.soil_moisture}%` }}
                  ></div>
                </div>
              </div>
            </div>

            {/* Temperature */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-col justify-between backdrop-blur-md">
              <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
                <span>TEMPERATURE</span>
                <Thermometer className="h-4 w-4 text-orange-400" />
              </div>
              <div>
                <span className="text-3xl font-bold text-white">
                  {telemetry.temperature.toFixed(1)}°C
                </span>
                <p className="text-slate-500 text-[10px] mt-2 font-mono">
                  Target: 22°C - 30°C
                </p>
              </div>
            </div>

            {/* Humidity */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-col justify-between backdrop-blur-md">
              <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
                <span>HUMIDITY</span>
                <Wind className="h-4 w-4 text-teal-400" />
              </div>
              <div>
                <span className="text-3xl font-bold text-white">
                  {telemetry.humidity.toFixed(1)}%
                </span>
                <p className="text-slate-500 text-[10px] mt-2 font-mono">
                  Atmospheric level
                </p>
              </div>
            </div>

            {/* Reservoir Water Level */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 flex flex-col justify-between backdrop-blur-md">
              <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
                <span>RESERVOIR LEVEL</span>
                <Activity className="h-4 w-4 text-purple-400" />
              </div>
              <div>
                <span className="text-3xl font-bold text-white">
                  {telemetry.water_level.toFixed(0)}%
                </span>
                <div className="w-full bg-slate-800 h-1.5 rounded-full mt-3 overflow-hidden">
                  <div 
                    className={`h-full transition-all duration-500 ${telemetry.water_level < 15 ? 'bg-red-500' : 'bg-purple-500'}`} 
                    style={{ width: `${telemetry.water_level}%` }}
                  ></div>
                </div>
              </div>
            </div>

          </div>

          {/* Real-time Telemetry Charts */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-5 backdrop-blur-md">
            <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-emerald-400" /> Real-time Telemetry Stream
            </h2>
            <div className="h-64 w-full">
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <XAxis dataKey="time" stroke="#64748b" fontSize={11} tickLine={false} />
                    <YAxis stroke="#64748b" fontSize={11} tickLine={false} />
                    <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", color: "#f8fafc" }} />
                    <Line type="monotone" dataKey="moisture" stroke="#0ea5e9" strokeWidth={2.5} name="Soil Moisture (%)" dot={false} />
                    <Line type="monotone" dataKey="temp" stroke="#f97316" strokeWidth={2} name="Temperature (°C)" dot={false} />
                    <Line type="monotone" dataKey="humid" stroke="#14b8a6" strokeWidth={1.5} name="Humidity (%)" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-slate-500 text-sm">
                  Waiting for telemetry aggregated metrics...
                </div>
              )}
            </div>
          </div>

          {/* Actuator control overrides */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-5 backdrop-blur-md">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Cpu className="h-5 w-5 text-sky-400" /> Edge Actuator Control Center
                </h2>
                <p className="text-slate-400 text-xs mt-1">
                  Manual physical override loops. Note: Edge Autopilot has local priority in case of dry soil.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                
                {/* Pump Status indicator */}
                <div className={`px-4 py-2 rounded-lg border flex items-center gap-2 font-mono text-sm ${telemetry.pump_status ? 'bg-sky-950/40 border-sky-500/80 text-sky-400' : 'bg-slate-950 border-slate-800 text-slate-500'}`}>
                  <span className={`h-2.5 w-2.5 rounded-full ${telemetry.pump_status ? 'bg-sky-400 animate-pulse' : 'bg-slate-700'}`}></span>
                  PUMP: {telemetry.pump_status ? 'ON' : 'OFF'}
                  {telemetry.flow_rate > 0 && <span className="text-[10px] text-sky-500">({telemetry.flow_rate.toFixed(1)} L/m)</span>}
                </div>

                {/* Turn On override */}
                <button 
                  onClick={() => handlePumpControl(!telemetry.pump_status)}
                  className={`px-4 py-2 rounded-lg font-semibold text-sm transition flex items-center gap-2 ${telemetry.pump_status ? 'bg-red-950/60 hover:bg-red-900/60 border border-red-800/80 text-red-400' : 'bg-sky-900/60 hover:bg-sky-800/60 border border-sky-800/80 text-sky-300'}`}
                >
                  <Power className="h-4 w-4" />
                  {telemetry.pump_status ? 'Force OFF' : 'Force ON'}
                </button>

                {/* Reset Safety lock */}
                <button 
                  onClick={handleResetSafety}
                  className="bg-slate-800 hover:bg-slate-700 border border-slate-700 px-4 py-2 rounded-lg font-semibold text-sm text-slate-300 transition flex items-center gap-2"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset Safety
                </button>

              </div>
            </div>
          </div>

        </div>

        {/* Right Column: Digital Twin Virtualization, 5G Config, ML Models */}
        <div className="space-y-6">
          
          {/* Digital Twin Visualization Panel */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 backdrop-blur-md">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Layers className="h-5 w-5 text-emerald-400" /> Digital Twin (DT) Node
              </h2>
              <span className="text-xs bg-slate-800 text-slate-400 px-2.5 py-1 rounded font-mono">
                Day {digitalTwin.crop_growth_stage} / 120
              </span>
            </div>

            {/* SVG Farm Twin Representation */}
            <div className="w-full bg-slate-950 border border-slate-800 rounded-xl p-4 flex justify-center relative overflow-hidden">
              <svg width="220" height="180" viewBox="0 0 220 180" className="overflow-visible">
                {/* Simulated Soil Profile */}
                <rect 
                  x="10" 
                  y="120" 
                  width="200" 
                  height="50" 
                  rx="6" 
                  // Color changes based on moisture level: Dry brown to Wet deep blue-green
                  fill={
                    digitalTwin.simulated_soil_moisture < 35 ? "#4c2813" : 
                    digitalTwin.simulated_soil_moisture < 65 ? "#2d3a24" : "#1a2c3a"
                  }
                  className="transition-all duration-1000"
                  stroke="#334155"
                  strokeWidth="1.5"
                />
                
                {/* Grid markings */}
                <line x1="10" y1="135" x2="210" y2="135" stroke="#334155" strokeDasharray="3,3" />
                
                {/* Ground Line */}
                <line x1="5" y1="120" x2="215" y2="120" stroke="#10b981" strokeWidth="2.5" />

                {/* Irrigation Piping and animated spray loops */}
                <line x1="30" y1="70" x2="190" y2="70" stroke="#475569" strokeWidth="3" />
                <line x1="110" y1="70" x2="110" y2="90" stroke="#475569" strokeWidth="2.5" />
                {/* Nozzle circle */}
                <circle cx="110" cy="90" r="4" fill="#64748b" />
                
                {/* Animated Sprinkler Water Spray Loops */}
                {telemetry.pump_status && (
                  <>
                    <path d="M 110,90 Q 95,100 80,120" fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="2,2" className="animate-[pulse_1s_infinite]" />
                    <path d="M 110,90 Q 110,102 110,120" fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="2,2" className="animate-[pulse_1s_infinite]" />
                    <path d="M 110,90 Q 125,100 140,120" fill="none" stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="2,2" className="animate-[pulse_1s_infinite]" />
                  </>
                )}

                {/* Tomato Crop Growing (Accelerated representation via day status) */}
                <g transform="translate(110, 120)">
                  {/* Stem */}
                  <line 
                    x1="0" 
                    y1="0" 
                    x2="0" 
                    y2={-getTwinPlantHeight(digitalTwin.crop_growth_stage)} 
                    stroke="#059669" 
                    strokeWidth={1.5 + (digitalTwin.crop_growth_stage / 60)} 
                    className="transition-all duration-1000"
                  />
                  {/* Leaves (draw depending on growth stage) */}
                  {digitalTwin.crop_growth_stage > 15 && (
                    <>
                      <path d="M 0,-15 Q -10,-20 -15,-10 Q -5,-8 0,-15" fill="#10b981" />
                      <path d="M 0,-15 Q 10,-20 15,-10 Q 5,-8 0,-15" fill="#10b981" />
                    </>
                  )}
                  {digitalTwin.crop_growth_stage > 45 && (
                    <>
                      <path d="M 0,-35 Q -12,-42 -20,-30 Q -8,-25 0,-35" fill="#10b981" />
                      <path d="M 0,-35 Q 12,-42 20,-30 Q 8,-25 0,-35" fill="#10b981" />
                    </>
                  )}
                  {digitalTwin.crop_growth_stage > 75 && (
                    <>
                      {/* Tomatoes */}
                      <circle cx="-10" cy="-28" r="4" fill="#ef4444" />
                      <circle cx="12" cy="-32" r="5" fill="#ef4444" />
                    </g>
                  )}
                </g>
              </svg>

              {/* Float Diagnostics */}
              <div className="absolute bottom-2 left-2 right-2 bg-slate-900/95 border border-slate-800 rounded px-2.5 py-1.5 flex justify-between text-[10px] font-mono">
                <div>ET0: <span className="text-emerald-400 font-bold">{digitalTwin.calculated_evapotranspiration} mm/d</span></div>
                <div>Sim Moisture: <span className="text-sky-400 font-bold">{digitalTwin.simulated_soil_moisture.toFixed(1)}%</span></div>
              </div>
            </div>

            {/* Health Bar progress indicator */}
            <div className="mt-4">
              <div className="flex justify-between items-center text-xs font-semibold mb-1">
                <span className="text-slate-400">Crop Health Index</span>
                <span className={
                  digitalTwin.simulated_health_score > 80 ? "text-emerald-400" :
                  digitalTwin.simulated_health_score > 55 ? "text-yellow-400" : "text-red-400"
                }>{digitalTwin.simulated_health_score}%</span>
              </div>
              <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                <div 
                  className={`h-full transition-all duration-500 ${
                    digitalTwin.simulated_health_score > 80 ? "bg-emerald-500" :
                    digitalTwin.simulated_health_score > 55 ? "bg-yellow-500" : "bg-red-500"
                  }`} 
                  style={{ width: `${digitalTwin.simulated_health_score}%` }}
                ></div>
              </div>
            </div>

          </div>

          {/* 5G Channel Network Emulator controller */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 backdrop-blur-md">
            <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-3">
              <Network className="h-5 w-5 text-emerald-400" /> 5G Network Simulator (QoS Control)
            </h2>
            
            <div className="space-y-4">
              
              {/* Distance Slider */}
              <div>
                <div className="flex justify-between text-xs font-medium text-slate-400 mb-1">
                  <span>UE-to-gNodeB Distance</span>
                  <span className="text-white font-mono">{gNodeBDistance} meters</span>
                </div>
                <input 
                  type="range" 
                  min="100" 
                  max="2000" 
                  value={gNodeBDistance} 
                  onChange={(e) => handleDistanceChange(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-500" 
                />
              </div>

              {/* 5G Performance Metrics */}
              <div className="grid grid-cols-2 gap-3 bg-slate-950 border border-slate-850 p-3 rounded-lg font-mono text-xs">
                <div>
                  <p className="text-slate-500 text-[10px]">SINR VALUE</p>
                  <p className={`font-bold mt-0.5 ${gNodeBSinr > 10 ? 'text-emerald-400' : gNodeBSinr > 0 ? 'text-yellow-400' : 'text-red-400'}`}>
                    {gNodeBSinr.toFixed(1)} dB
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 text-[10px]">5G CHANNEL CAPACITY</p>
                  <p className="font-bold text-white mt-0.5">
                    {gNodeBSinr > 0 ? (24.2 - (gNodeBDistance - 350)/150).toFixed(1) : "0.5"} Mbps
                  </p>
                </div>
                <div className="col-span-2 pt-2 border-t border-slate-900">
                  <p className="text-slate-500 text-[10px]">TRAFFIC DELAYS</p>
                  <p className="text-slate-300 mt-0.5 flex flex-col gap-0.5">
                    <span>• URLLC (Alarms): <span className="text-emerald-400">&lt; 3ms</span></span>
                    <span>• mMTC (Telemetry): <span className="text-sky-400">~{25 + Math.round(gNodeBDistance / 100)}ms</span></span>
                    <span>• eMBB (Images): <span className="text-yellow-400">~{50 + Math.round(gNodeBDistance / 20)}ms</span></span>
                  </p>
                </div>
              </div>

            </div>
          </div>

          {/* YOLOv8 Animal Intrusion Panel */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 backdrop-blur-md">
            <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-3">
              <ShieldAlert className="h-5 w-5 text-red-400" /> YOLOv8 Security Camera Node
            </h2>

            <div className="space-y-4">
              <div>
                <p className="text-slate-400 text-xs mb-3">
                  Upload frame or simulate farm animal intrusion (cows/sheep) entering field boundary:
                </p>
                <div className="flex gap-2">
                  <select 
                    value={selectedAnimal} 
                    onChange={(e) => setSelectedAnimal(e.target.value)}
                    className="bg-slate-950 border border-slate-800 text-slate-300 text-xs rounded-lg p-2.5 flex-1 focus:ring-emerald-500 focus:border-emerald-500"
                  >
                    <option value="cow">Cow Intruder</option>
                    <option value="sheep">Sheep Intruder</option>
                    <option value="dog">Feral Dog</option>
                    <option value="bird">Pest Bird flock</option>
                  </select>
                  
                  <button 
                    onClick={handleSimulateIntrusion}
                    className="bg-red-900 hover:bg-red-800 border border-red-800 px-4 py-2.5 rounded-lg text-red-200 text-xs font-semibold transition"
                  >
                    Trigger Intrusion
                  </button>
                </div>
              </div>

            </div>
          </div>

          {/* Machine Learning Analytics */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 backdrop-blur-md">
            <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-3">
              <Sliders className="h-5 w-5 text-purple-400" /> Scikit-Learn Predictive Analytics
            </h2>

            <div className="space-y-3 font-mono text-xs">
              <div className="bg-slate-950 border border-slate-900 p-2.5 rounded-lg flex justify-between items-center">
                <span className="text-slate-400">Predicted Yield (kg/ha)</span>
                <span className="text-purple-400 font-bold text-sm">
                  {mlPredictions.crop_yield_prediction.toFixed(0)} kg
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-900 p-2.5 rounded-lg flex justify-between items-center">
                <span className="text-slate-400">Irrigation Target (L/day)</span>
                <span className="text-sky-400 font-bold text-sm">
                  {mlPredictions.recommended_irrigation_volume.toFixed(0)} L
                </span>
              </div>
              <div className="bg-slate-950 border border-slate-900 p-2.5 rounded-lg flex justify-between items-center">
                <span className="text-slate-400">Fungal Pathogen Risk (%)</span>
                <span className={`font-bold text-sm ${mlPredictions.predicted_disease_risk > 50 ? 'text-red-400' : 'text-emerald-400'}`}>
                  {mlPredictions.predicted_disease_risk.toFixed(1)}%
                </span>
              </div>
            </div>
          </div>

        </div>

      </div>

      {/* Bottom Row: Unified System Log Viewer */}
      <div className="mt-8 bg-slate-900/50 border border-slate-800 rounded-xl p-5 backdrop-blur-md">
        <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-4">
          <Terminal className="h-5 w-5 text-emerald-400" /> Unified Architecture Console logs (PostgreSQL stream)
        </h2>
        
        <div className="bg-slate-950 border border-slate-850 rounded-lg p-3 h-52 overflow-y-auto font-mono text-xs text-slate-300 flex flex-col gap-2">
          {logs.map((log) => {
            const labelColor = 
              log.service_name === 'Edge' ? 'text-blue-400' :
              log.service_name === 'Fog_Vision' ? 'text-yellow-400' :
              log.service_name === 'Cloud' ? 'text-emerald-400' :
              log.service_name === 'ML' ? 'text-purple-400' : 'text-slate-400';

            const levelColor = 
              log.level === 'CRITICAL' ? 'bg-red-950/60 border-red-800/80 text-red-400' :
              log.level === 'WARNING' ? 'bg-yellow-950/40 border-yellow-800/80 text-yellow-400' :
              'bg-slate-900 border-slate-800 text-slate-500';

            return (
              <div key={log.id} className="border-b border-slate-900 pb-1.5 flex flex-col md:flex-row md:justify-between md:items-start gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-500 text-[10px]">
                    [{new Date(log.timestamp).toLocaleTimeString()}]
                  </span>
                  <span className={`font-semibold ${labelColor}`}>
                    [{log.service_name.toUpperCase()}]
                  </span>
                  <span className={`text-[9px] px-1 border rounded ${levelColor}`}>
                    {log.level}
                  </span>
                  <span>{log.message}</span>
                </div>
                {log.traffic_class && (
                  <div className="text-[10px] text-slate-500 font-medium">
                    5G QoS: <span className="text-slate-400">{log.traffic_class}</span> | 
                    Latency: <span className="text-emerald-500">{(log.network_latency_sec! * 1000).toFixed(0)}ms</span> | 
                    SINR: <span className="text-indigo-400">{log.network_sinr_db}dB</span>
                  </div>
                )}
              </div>
            );
          })}
          {logs.length === 0 && (
            <div className="text-slate-500 h-full flex items-center justify-center">
              No logs populated in system_logs database yet...
            </div>
          )}
        </div>
      </div>

    </div>
  );
}

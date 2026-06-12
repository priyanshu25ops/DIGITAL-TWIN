import time
import math
import random
import requests
from flask import Flask, request, jsonify
from prometheus_client import start_http_server, Counter, Gauge, Histogram, generate_latest, CONTENT_TYPE_LATEST

app = Flask(__name__)

@app.after_request
def add_cors_headers(response):
    response.headers['Access-Control-Allow-Origin'] = '*'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type,Authorization'
    response.headers['Access-Control-Allow-Methods'] = 'GET,POST,PUT,DELETE,OPTIONS'
    return response

# Prometheus Metrics definition
PACKETS_TOTAL = Counter(
    'gnodeb_traffic_packets_total', 
    'Total packets processed through 5G gNodeB', 
    ['traffic_class', 'status']
)
CHANNEL_DISTANCE = Gauge(
    'gnodeb_device_distance_meters', 
    'Simulated distance between UE and gNodeB in meters'
)
CHANNEL_SINR = Gauge(
    'gnodeb_sinr_db', 
    'Signal-to-Interference-plus-Noise Ratio in dB'
)
CHANNEL_THROUGHPUT = Gauge(
    'gnodeb_throughput_mbps', 
    'Simulated 5G channel capacity in Mbps'
)
LATENCY_HISTOGRAM = Histogram(
    'gnodeb_latency_seconds', 
    'Simulated network transmission latency in seconds', 
    ['traffic_class']
)

# Simulated Network & Physical parameters (Configurable)
network_config = {
    "distance": 350.0,            # Meters from base station (gNodeB)
    "path_loss_exponent": 3.0,     # Suburban/Urban environment exponent
    "tx_power_dbm": 43.0,          # standard gNodeB Tx power (20W)
    "bandwidth_mhz": {
        "URLLC": 10.0,             # Narrow band for ultra-reliability
        "mMTC": 20.0,              # Telemetry bands
        "eMBB": 100.0              # Wideband high speed (millimeter wave / mid-band)
    },
    "noise_floor_dbm": -114.0      # Thermal noise in 1 MHz bandwidth
}

def calculate_channel_conditions(traffic_class):
    dist = network_config["distance"]
    n = network_config["path_loss_exponent"]
    p_tx = network_config["tx_power_dbm"]
    bw_hz = network_config["bandwidth_mhz"][traffic_class] * 1e6
    
    # 1. Log-distance Path Loss Model
    # PL(d) = PL(d0) + 10 * n * log10(d/d0) + ShadowFading
    # Assume PL(d0 = 1m) = 32.4 dB (free space loss at 2.4GHz at 1m)
    pl_d0 = 32.4
    if dist < 1.0:
        dist = 1.0
    
    path_loss = pl_d0 + 10.0 * n * math.log10(dist)
    
    # Shadow fading (random Gaussian variation in dB)
    shadow_fading = random.normalvariate(0.0, 3.0)
    total_loss = path_loss + shadow_fading
    
    # Received Signal Power (dBm)
    p_rx = p_tx - total_loss
    
    # 2. Noise calculation: Thermal Noise Power = -174 dBm/Hz + 10*log10(Bandwidth)
    noise_power = -174.0 + 10.0 * math.log10(bw_hz)
    
    # 3. SINR calculation (assume small interference of -105 dBm)
    interference_dbm = -105.0
    noise_plus_interference = 10.0 * math.log10(
        math.pow(10, noise_power/10.0) + math.pow(10, interference_dbm/10.0)
    )
    
    sinr_db = p_rx - noise_plus_interference
    
    # 4. Shannon Capacity (bps) = B * log2(1 + SINR_linear)
    sinr_linear = math.pow(10, sinr_db / 10.0)
    capacity_bps = bw_hz * math.log2(1.0 + sinr_linear)
    capacity_mbps = capacity_bps / 1e6
    
    # Update metrics
    CHANNEL_DISTANCE.set(dist)
    CHANNEL_SINR.set(sinr_db)
    CHANNEL_THROUGHPUT.set(capacity_mbps)
    
    return sinr_db, capacity_mbps

def simulate_5g_latency_and_loss(traffic_class, payload_size_bytes):
    sinr, capacity = calculate_channel_conditions(traffic_class)
    
    # Drop packet if SINR is extremely poor (out of range/outage)
    if sinr < -12.0:
        PACKETS_TOTAL.labels(traffic_class=traffic_class, status='dropped').inc()
        return None, True # Dropped due to no signal
        
    # Standard profile variables
    latency = 0.0
    dropped = False
    
    if traffic_class == 'URLLC':
        # URLLC: Ultra-reliable low-latency. Standard latency < 5ms.
        # Uniform low latency, high reliability
        latency = random.uniform(0.001, 0.004)
        # Drop probability is negligible (99.999% reliability)
        drop_probability = 0.00001
        
        # If distance is too far (> 1000m), URLLC connection drops out due to MCS failure
        if network_config["distance"] > 1000:
            drop_probability = 0.4
            
        dropped = random.random() < drop_probability

    elif traffic_class == 'mMTC':
        # mMTC: Massive Machine Type. Sensor telemetry.
        # High connection density leads to minor queueing delays.
        # Normal distribution, mean 25ms, std 8ms.
        latency = max(0.010, random.normalvariate(0.025, 0.008))
        
        # Drop probability increases with distance
        drop_probability = 0.005 + (network_config["distance"] / 4000.0)
        dropped = random.random() < drop_probability

    elif traffic_class == 'eMBB':
        # eMBB: Enhanced Mobile Broadband. Camera/Image upload.
        # High payload size increases transfer time: Time = size / capacity
        transmission_delay = (payload_size_bytes * 8) / (capacity * 1e6)
        
        # Base network latency is higher (log-normal distribution)
        base_latency = random.lognormvariate(math.log(0.040), 0.25)
        latency = base_latency + transmission_delay
        
        # Drop rate is slightly higher under bad SINR
        drop_probability = 0.015
        if sinr < 0.0:
            drop_probability = 0.08
        dropped = random.random() < drop_probability

    else:
        # Fallback
        latency = 0.010
        dropped = False
        
    if dropped:
        PACKETS_TOTAL.labels(traffic_class=traffic_class, status='dropped').inc()
        return None, True
        
    PACKETS_TOTAL.labels(traffic_class=traffic_class, status='delivered').inc()
    LATENCY_HISTOGRAM.labels(traffic_class=traffic_class).observe(latency)
    return latency, False

@app.route("/health", methods=["GET"])
def health():
    return jsonify({
        "status": "online",
        "distance": network_config["distance"],
        "sinr_db": round(calculate_channel_conditions("mMTC")[0], 2)
    })

@app.route("/configure", methods=["POST", "OPTIONS"])
def configure():
    if request.method == "OPTIONS":
        return "", 200
    data = request.get_json() or {}
    
    if "distance" in data:
        network_config["distance"] = float(data["distance"])
    if "path_loss_exponent" in data:
        network_config["path_loss_exponent"] = float(data["path_loss_exponent"])
    if "tx_power_dbm" in data:
        network_config["tx_power_dbm"] = float(data["tx_power_dbm"])
        
    return jsonify({
        "status": "configured",
        "config": network_config
    })

@app.route("/forward", methods=["POST"])
def forward():
    data = request.get_json()
    if not data or "target_url" not in data or "payload" not in data:
        return jsonify({"error": "Missing parameters. Required: target_url, payload"}), 400
        
    target_url = data["target_url"]
    traffic_class = data.get("traffic_class", "mMTC")
    payload = data["payload"]
    
    # Calculate payload size in bytes
    payload_str = str(payload)
    payload_size = len(payload_str.encode('utf-8'))
    
    # Run 5G latency and loss simulation
    latency, dropped = simulate_5g_latency_and_loss(traffic_class, payload_size)
    
    if dropped:
        print(f"[5G SIMULATOR] Packet DROPPED! Traffic Class: {traffic_class}, Size: {payload_size} bytes, UE Distance: {network_config['distance']}m")
        return jsonify({
            "error": "Packet dropped by 5G Network Simulator",
            "traffic_class": traffic_class,
            "distance": network_config["distance"],
            "status": "dropped"
        }), 408 # Request Timeout / drop
        
    # Inject network latency (sleep duration)
    print(f"[5G SIMULATOR] Packet forwarding... Traffic: {traffic_class}, Size: {payload_size} B, Injecting Latency: {latency * 1000:.1f}ms, Distance: {network_config['distance']}m")
    time.sleep(latency)
    
    # Forward the packet to the Cloud Backend API
    try:
        start_post = time.time()
        # Add simulator metadata so the Cloud knows the 5G parameters
        # This will be logged directly into PostgreSQL system logs!
        headers = {
            "X-5G-Latency-Sec": str(latency),
            "X-5G-SINR-dB": str(round(calculate_channel_conditions(traffic_class)[0], 2)),
            "X-5G-Distance-Meters": str(network_config["distance"]),
            "X-5G-Traffic-Class": traffic_class
        }
        res = requests.post(target_url, json=payload, headers=headers, timeout=5)
        
        return jsonify({
            "status": "forwarded",
            "http_status": res.status_code,
            "simulated_latency_sec": latency,
            "actual_cloud_response": res.json() if res.headers.get('content-type') == 'application/json' else res.text
        })
    except Exception as e:
        print(f"[5G SIMULATOR ERROR] Failed to connect to cloud target {target_url}: {e}")
        return jsonify({
            "error": "Could not connect to cloud target",
            "details": str(e)
        }), 502

@app.route("/metrics", methods=["GET"])
def metrics():
    # Expose metrics to Prometheus scraping
    return generate_latest(registry), 200, {'Content-Type': CONTENT_TYPE_LATEST}

if __name__ == "__main__":
    # Start metrics API server on port 5002
    print("[5G SIMULATOR] Starting 5G Channel Simulator on port 5002...")
    app.run(host="0.0.0.0", port=5002)

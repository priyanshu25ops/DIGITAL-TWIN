import time
import json
import random
import paho.mqtt.client as mqtt

# Configuration
MQTT_BROKER = "127.0.0.1"
MQTT_PORT = 1883
TOPIC_TELEMETRY = "farm/zone1/sensors"
TOPIC_COMMANDS = "farm/zone1/actuators"
TOPIC_ALERTS = "farm/zone1/alerts"

# Initial Simulated Physical States
state = {
    "soil_moisture": 32.0,      # Starting dry to trigger autopilot
    "temperature": 27.5,
    "humidity": 62.0,
    "water_level": 85.0,        # Reservoir level percentage
    "flow_rate": 0.0,
    "total_water_used": 12.5,
    "pump_status": False,
    "safety_triggered": False,
    "pump_start_time": 0
}

def on_connect(client, userdata, flags, rc):
    if rc == 0:
        print("[VIRTUAL EDGE] Connected to MQTT Broker successfully!")
        client.subscribe(TOPIC_COMMANDS)
        print(f"[VIRTUAL EDGE] Subscribed to commands topic: {TOPIC_COMMANDS}")
    else:
        print(f"[VIRTUAL EDGE] Connection failed with code {rc}")

def on_message(client, userdata, msg):
    global state
    print(f"[VIRTUAL EDGE] Received message on topic {msg.topic}: {msg.payload.decode()}")
    try:
        payload = json.loads(msg.payload.decode())
        
        # Check command for pump
        if "pump" in payload:
            turn_on = bool(payload["pump"])
            if state["safety_triggered"] and turn_on:
                alert_payload = {
                    "device_id": "ESP32_Edge_Zone1",
                    "alert": "Cannot start pump: Safety lock active (Zero Flow/Dry Run detected).",
                    "timestamp": int(time.time() * 1000)
                }
                client.publish(TOPIC_ALERTS, json.dumps(alert_payload))
                print("[VIRTUAL EDGE] Rejected pump activation: Safety Lock active.")
                return
            
            state["pump_status"] = turn_on
            if turn_on:
                state["pump_start_time"] = time.time()
                print("[VIRTUAL EDGE] Pump relay turned ON.")
            else:
                state["flow_rate"] = 0.0
                print("[VIRTUAL EDGE] Pump relay turned OFF.")
                
        if "reset_safety" in payload:
            if payload["reset_safety"]:
                state["safety_triggered"] = False
                print("[VIRTUAL EDGE] Safety lock reset.")
                alert_payload = {
                    "device_id": "ESP32_Edge_Zone1",
                    "alert": "Safety lock reset command executed.",
                    "timestamp": int(time.time() * 1000)
                }
                client.publish(TOPIC_ALERTS, json.dumps(alert_payload))

    except Exception as e:
        print(f"[VIRTUAL EDGE] Error parsing command message: {e}")

def simulate_physics():
    global state
    # Natural environment dynamics
    # Temp fluctuates slightly
    state["temperature"] += random.uniform(-0.1, 0.1)
    state["temperature"] = max(15.0, min(state["temperature"], 45.0))
    
    # Humidity fluctuates
    state["humidity"] += random.uniform(-0.5, 0.5)
    state["humidity"] = max(20.0, min(state["humidity"], 95.0))

    if state["pump_status"] and not state["safety_triggered"]:
        # Pump is running: moisture goes up, reservoir drains, flow is active
        state["flow_rate"] = round(random.uniform(5.2, 5.8), 2)
        state["soil_moisture"] += random.uniform(1.5, 2.5) # moisture rises quickly
        state["soil_moisture"] = min(state["soil_moisture"], 100.0)
        
        # Drain the reservoir
        state["water_level"] -= random.uniform(0.5, 1.0)
        state["water_level"] = max(state["water_level"], 0.0)
        
        # Increment water used
        state["total_water_used"] += state["flow_rate"] * (2 / 60.0) # 2 seconds of flow
        
        # Check safety: reservoir run-dry
        if state["water_level"] < 5.0:
            state["pump_status"] = False
            state["flow_rate"] = 0.0
            state["safety_triggered"] = True
            print("[VIRTUAL EDGE] SAFETY TRIGGERED: Reservoir Empty! Pump shutdown.")
            alert_payload = {
                "device_id": "ESP32_Edge_Zone1",
                "alert": "CRITICAL: Pump shut down automatically - Water reservoir is empty!",
                "timestamp": int(time.time() * 1000)
            }
            client.publish(TOPIC_ALERTS, json.dumps(alert_payload))
            
    else:
        # Pump is off: soil dries out naturally
        state["flow_rate"] = 0.0
        state["soil_moisture"] -= random.uniform(0.05, 0.15) # slow dry out
        state["soil_moisture"] = max(state["soil_moisture"], 10.0)
        
        # Rain simulation (occasionally refill water reservoir/moist soil)
        if random.random() < 0.02: # 2% chance per step
            print("[VIRTUAL EDGE] Simulated natural rain refilling reservoir and soil.")
            state["water_level"] = min(100.0, state["water_level"] + random.uniform(15.0, 30.0))
            state["soil_moisture"] = min(100.0, state["soil_moisture"] + random.uniform(10.0, 20.0))
            alert_payload = {
                "device_id": "ESP32_Edge_Zone1",
                "alert": "INFO: Natural rain detected. Reservoir level increased.",
                "timestamp": int(time.time() * 1000)
            }
            client.publish(TOPIC_ALERTS, json.dumps(alert_payload))

    # Edge Autopilot Logic
    if not state["safety_triggered"]:
        if state["soil_moisture"] < 35.0:
            if not state["pump_status"]:
                print(f"[VIRTUAL EDGE AUTOPILOT] Soil moisture ({state['soil_moisture']:.1f}%) < 35%. Turning pump ON.")
                state["pump_status"] = True
                state["pump_start_time"] = time.time()
                alert_payload = {
                    "device_id": "ESP32_Edge_Zone1",
                    "alert": f"ALERT: Soil dry ({state['soil_moisture']:.1f}%). Edge Autopilot triggered irrigation.",
                    "timestamp": int(time.time() * 1000)
                }
                client.publish(TOPIC_ALERTS, json.dumps(alert_payload))
        elif state["soil_moisture"] > 65.0:
            if state["pump_status"]:
                print(f"[VIRTUAL EDGE AUTOPILOT] Soil moisture ({state['soil_moisture']:.1f}%) > 65%. Turning pump OFF.")
                state["pump_status"] = False
                state["flow_rate"] = 0.0
                alert_payload = {
                    "device_id": "ESP32_Edge_Zone1",
                    "alert": f"INFO: Soil saturated ({state['soil_moisture']:.1f}%). Edge Autopilot stopped irrigation.",
                    "timestamp": int(time.time() * 1000)
                }
                client.publish(TOPIC_ALERTS, json.dumps(alert_payload))

if __name__ == "__main__":
    print("[VIRTUAL EDGE] Starting simulated ESP32 device...")
    client = mqtt.Client(client_id="ESP32_Edge_Zone1")
    client.on_connect = on_connect
    client.on_message = on_message
    
    try:
        client.connect(MQTT_BROKER, MQTT_PORT, 60)
    except Exception as e:
        print(f"[VIRTUAL EDGE] Could not connect to MQTT Broker at {MQTT_BROKER}:{MQTT_PORT}. Make sure Mosquitto container is running! Error: {e}")
        print("[VIRTUAL EDGE] Waiting 5 seconds before retrying...")
        time.sleep(5)
        # Try once more or continue, we loop anyway
    
    client.loop_start()
    
    try:
        while True:
            # Simulate environment and autopilot decision
            simulate_physics()
            
            # Send telemetry JSON payload
            payload = {
                "device_id": "ESP32_Edge_Zone1",
                "timestamp": int(time.time() * 1000),
                "soil_moisture": round(state["soil_moisture"], 2),
                "temperature": round(state["temperature"], 2),
                "humidity": round(state["humidity"], 2),
                "water_level": round(state["water_level"], 2),
                "flow_rate": round(state["flow_rate"], 2),
                "total_water_used": round(state["total_water_used"], 2),
                "pump_status": state["pump_status"]
            }
            
            try:
                client.publish(TOPIC_TELEMETRY, json.dumps(payload))
                print(f"[VIRTUAL EDGE] Published: Moisture={payload['soil_moisture']}%, Temp={payload['temperature']}C, Pump={payload['pump_status']}")
            except Exception as e:
                print(f"[VIRTUAL EDGE] Telemetry publish error: {e}")
                
            time.sleep(2.0) # publish every 2 seconds for active CLI feedback
    except KeyboardInterrupt:
        print("[VIRTUAL EDGE] Stopping ESP32 Simulator...")
        client.disconnect()

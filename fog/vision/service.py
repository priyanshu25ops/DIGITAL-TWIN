import os
import requests
from flask import Flask, request, jsonify
import cv2
import numpy as np
from ultralytics import YOLO

app = Flask(__name__)

@app.after_request
def add_cors_headers(response):
    response.headers['Access-Control-Allow-Origin'] = '*'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type,Authorization'
    response.headers['Access-Control-Allow-Methods'] = 'GET,POST,PUT,DELETE,OPTIONS'
    return response

# YOLOv8 Target Animal classes from COCO dataset
ANIMAL_CLASSES = {
    14: "bird",
    15: "cat",
    16: "dog",
    17: "horse",
    18: "sheep",
    19: "cow",
    20: "elephant",
    21: "bear",
    22: "zebra",
    23: "giraffe"
}

# Load YOLOv8 Nano model (downloads yolov8n.pt automatically on first run)
print("[YOLO SERVICE] Loading YOLOv8 Nano model...")
model = YOLO("yolov8n.pt")
print("[YOLO SERVICE] Model loaded successfully.")

FOG_GATEWAY_URL = "http://127.0.0.1:5001/api/intrusion"

@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "online", "model": "yolov8n.pt"})

@app.route("/detect", methods=["POST"])
def detect():
    if "image" not in request.files:
        return jsonify({"error": "No image file provided in request"}), 400
        
    file = request.files["image"]
    file_bytes = np.frombuffer(file.read(), np.uint8)
    image = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
    
    if image is None:
        return jsonify({"error": "Invalid image payload"}), 400

    # Run YOLOv8 Nano Inference
    results = model(image, verbose=False)
    
    detections = []
    intrusion_detected = False
    detected_animal = None
    max_conf = 0.0

    for result in results:
        boxes = result.boxes
        for box in boxes:
            class_id = int(box.cls[0].item())
            confidence = float(box.conf[0].item())
            
            # Check if detected object is an agricultural intruder animal
            if class_id in ANIMAL_CLASSES:
                label = ANIMAL_CLASSES[class_id]
                intrusion_detected = True
                if confidence > max_conf:
                    max_conf = confidence
                    detected_animal = label

                bbox = box.xyxy[0].tolist() # [xmin, ymin, xmax, ymax]
                detections.append({
                    "class": label,
                    "confidence": round(confidence, 2),
                    "box": [round(x, 1) for x in bbox]
                })

    # If intrusion is detected, alert the local Fog Gateway
    if intrusion_detected and detected_animal:
        print(f"[YOLO DETECTION] Intruder detected: {detected_animal} ({max_conf * 100:.1f}%)")
        try:
            payload = {
                "detected_class": detected_animal,
                "confidence": round(max_conf, 2)
            }
            res = requests.post(FOG_GATEWAY_URL, json=payload, timeout=5)
            print(f"[YOLO GATEWAY ALERT] Gateway response: {res.status_code}")
        except Exception as e:
            print(f"[YOLO GATEWAY ALERT ERROR] Failed to notify Fog Gateway: {e}")

    return jsonify({
        "status": "processed",
        "intrusion_detected": intrusion_detected,
        "primary_intruder": detected_animal,
        "detections": detections
    })

# Simulation endpoint to test end-to-end alarms without uploading real images
@app.route("/simulate", methods=["POST", "OPTIONS"])
def simulate():
    if request.method == "OPTIONS":
        return "", 200
    data = request.get_json() or {}
    animal = data.get("animal", "cow")
    confidence = data.get("confidence", 0.92)
    
    print(f"[YOLO SIMULATION] Simulating intrusion: {animal} ({confidence*100:.1f}%)")
    try:
        payload = {
            "detected_class": animal,
            "confidence": confidence
        }
        res = requests.post(FOG_GATEWAY_URL, json=payload, timeout=5)
        return jsonify({
            "status": "simulated",
            "animal": animal,
            "confidence": confidence,
            "gateway_status": res.status_code
        })
    except Exception as e:
        return jsonify({
            "status": "failed_simulation",
            "error": str(e)
        }), 500

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5003))
    print(f"[YOLO SERVICE] Starting Flask application on port {port}...")
    app.run(host="0.0.0.0", port=port)

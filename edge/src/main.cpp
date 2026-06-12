#include <Arduino.h>
#include "config.h"
#include "sensors.h"
#include "actuators.h"
#include "mqtt_handler.h"

uint32_t lastTelemetryTime = 0;

// Callback function implemented to bridge actuators.h warning triggers to MQTT
void forwardActuatorAlert(const char* message) {
    publishAlert(message);
}

void setup() {
    Serial.begin(115200);
    Serial.println("\n--- Smart Agriculture ESP32 Edge Device ---");

    // Initialize systems
    setupWiFi();
    initSensors();
    initActuators(forwardActuatorAlert);
    initMQTT();

    lastTelemetryTime = millis();
}

void loop() {
    // Keep WiFi & MQTT connected
    if (WiFi.status() == WL_CONNECTED) {
        if (!mqttClient.connected()) {
            reconnectMQTT();
        }
        mqttClient.loop();
    }

    // Read sensor metrics
    SensorData currentData = readSensors();

    // Verify actuator safety margins (dry run protection, blockage warnings)
    verifyPumpSafety(currentData.flowRate, currentData.waterLevel);

    // Edge Autopilot Logic (Local decision making for high availability)
    if (!safetyTriggered) {
        if (currentData.soilMoisture < MOISTURE_THRESHOLD_DRY) {
            if (!isPumpOn) {
                Serial.printf("[AUTOPILOT] Soil moisture (%.2f%%) below dry threshold (%.2f%%). Triggering Pump.\n", 
                              currentData.soilMoisture, MOISTURE_THRESHOLD_DRY);
                setPumpState(true);
                publishAlert("ALERT: Soil dry. Edge Autopilot triggered irrigation.");
            }
        } else if (currentData.soilMoisture > MOISTURE_THRESHOLD_WET) {
            if (isPumpOn) {
                Serial.printf("[AUTOPILOT] Soil moisture (%.2f%%) exceeded target threshold (%.2f%%). Stopping Pump.\n", 
                              currentData.soilMoisture, MOISTURE_THRESHOLD_WET);
                setPumpState(false);
                publishAlert("INFO: Soil saturated. Edge Autopilot stopped irrigation.");
            }
        }
    }

    // Periodically send telemetry to Fog Node
    uint32_t now = millis();
    if (now - lastTelemetryTime >= TELEMETRY_INTERVAL) {
        publishTelemetry(currentData, isPumpOn);
        lastTelemetryTime = now;

        // Print local diagnostics
        Serial.printf("[DIAGNOSTIC] Moisture: %.1f%% | Temp: %.1fC | Humid: %.1f%% | Reservoir: %.1f%% | Pump: %s\n",
                      currentData.soilMoisture, currentData.temperature, currentData.humidity,
                      currentData.waterLevel, isPumpOn ? "ON" : "OFF");
    }

    delay(100); // Tiny delay to prevent CPU spinning
}

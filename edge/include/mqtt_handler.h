#ifndef MQTT_HANDLER_H
#define MQTT_HANDLER_H

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include "config.h"
#include "sensors.h"
#include "actuators.h"

WiFiClient espClient;
PubSubClient mqttClient(espClient);

// Forward declaration of actuator function
void setPumpState(bool turnOn);
void resetSafetyLock();

// Callback function executed when message is received from MQTT Broker
void mqttCallback(char* topic, byte* payload, unsigned int length) {
    Serial.print("[MQTT] Message arrived on topic: ");
    Serial.println(topic);

    // Parse JSON
    StaticJsonDocument<256> doc;
    DeserializationError error = deserializeJson(doc, payload, length);
    if (error) {
        Serial.print("[MQTT] JSON Deserialization failed: ");
        Serial.println(error.c_str());
        return;
    }

    // Handle incoming fields
    if (doc.containsKey("pump")) {
        bool pumpState = doc["pump"].as<bool>();
        Serial.printf("[MQTT] Command received - Set Pump: %s\n", pumpState ? "ON" : "OFF");
        setPumpState(pumpState);
    }
    
    if (doc.containsKey("reset_safety")) {
        if (doc["reset_safety"].as<bool>()) {
            Serial.println("[MQTT] Command received - Reset Safety Lock");
            resetSafetyLock();
        }
    }
}

void setupWiFi() {
    delay(10);
    Serial.println();
    Serial.print("[WIFI] Connecting to ");
    Serial.println(WIFI_SSID);

    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

    int retries = 0;
    while (WiFi.status() != WL_CONNECTED && retries < 15) {
        delay(500);
        Serial.print(".");
        retries++;
    }

    if (WiFi.status() == WL_CONNECTED) {
        Serial.println("");
        Serial.println("[WIFI] connected.");
        Serial.print("[WIFI] IP address: ");
        Serial.println(WiFi.localIP());
    } else {
        Serial.println("\n[WIFI] Connection failed (Simulated/Offline mode enabled).");
    }
}

void reconnectMQTT() {
    // Loop until we're reconnected or let the main loop proceed
    if (!mqttClient.connected()) {
        Serial.print("[MQTT] Attempting connection...");
        
        // Attempt to connect
        if (mqttClient.connect(MQTT_CLIENT_ID)) {
            Serial.println("connected");
            // Subscribe to commands topic
            mqttClient.subscribe(TOPIC_COMMANDS);
            Serial.printf("[MQTT] Subscribed to topic: %s\n", TOPIC_COMMANDS);
        } else {
            Serial.print("failed, rc=");
            Serial.print(mqttClient.state());
            Serial.println(" (will try again in next interval)");
        }
    }
}

void initMQTT() {
    mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
    mqttClient.setCallback(mqttCallback);
}

void publishTelemetry(const SensorData& data, bool pumpStatus) {
    if (!mqttClient.connected()) {
        return;
    }

    StaticJsonDocument<512> doc;
    doc["device_id"] = MQTT_CLIENT_ID;
    doc["timestamp"] = millis(); // Local ESP32 relative timestamp
    doc["soil_moisture"] = data.soilMoisture;
    doc["temperature"] = data.temperature;
    doc["humidity"] = data.humidity;
    doc["water_level"] = data.waterLevel;
    doc["flow_rate"] = data.flowRate;
    doc["total_water_used"] = data.totalWaterUsed;
    doc["pump_status"] = pumpStatus;

    char buffer[512];
    serializeJson(doc, buffer);

    bool success = mqttClient.publish(TOPIC_TELEMETRY, buffer);
    if (success) {
        Serial.println("[MQTT] Telemetry published successfully.");
    } else {
        Serial.println("[MQTT] Telemetry publishing failed.");
    }
}

void publishAlert(const char* alertMessage) {
    if (!mqttClient.connected()) {
        Serial.printf("[MQTT ALERT LOCAL] %s\n", alertMessage);
        return;
    }

    StaticJsonDocument<256> doc;
    doc["device_id"] = MQTT_CLIENT_ID;
    doc["alert"] = alertMessage;
    doc["timestamp"] = millis();

    char buffer[256];
    serializeJson(doc, buffer);

    mqttClient.publish(TOPIC_ALERTS, buffer);
    Serial.printf("[MQTT ALERT PUBLISHED] %s\n", alertMessage);
}

#endif // MQTT_HANDLER_H

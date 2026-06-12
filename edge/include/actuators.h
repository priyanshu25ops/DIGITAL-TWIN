#ifndef ACTUATORS_H
#define ACTUATORS_H

#include <Arduino.h>
#include "config.h"

// Pump status variables
bool isPumpOn = false;
uint32_t pumpStartTime = 0;
bool safetyTriggered = false;

// Callback function to report warnings back to the main app (and then MQTT)
typedef void (*WarningCallback)(const char* alertMessage);
WarningCallback triggerWarning = nullptr;

void initActuators(WarningCallback callback) {
    pinMode(PIN_PUMP_RELAY, OUTPUT);
    digitalWrite(PIN_PUMP_RELAY, LOW); // Ensure off by default
    isPumpOn = false;
    safetyTriggered = false;
    triggerWarning = callback;
}

void setPumpState(bool turnOn) {
    if (safetyTriggered && turnOn) {
        Serial.println("[ACTUATOR] Safety mode active! Clear error before turning on pump.");
        if (triggerWarning) {
            triggerWarning("Cannot start pump: Safety lock active (Zero Flow detected).");
        }
        return;
    }

    if (turnOn) {
        digitalWrite(PIN_PUMP_RELAY, HIGH);
        if (!isPumpOn) {
            pumpStartTime = millis();
            isPumpOn = true;
            Serial.println("[ACTUATOR] Water Pump RELAY turned ON.");
        }
    } else {
        digitalWrite(PIN_PUMP_RELAY, LOW);
        isPumpOn = false;
        Serial.println("[ACTUATOR] Water Pump RELAY turned OFF.");
    }
}

// Check pump status and safety constraints
void verifyPumpSafety(float flowRate, float waterLevel) {
    if (!isPumpOn) {
        return;
    }

    uint32_t activeDuration = millis() - pumpStartTime;

    // Safety 1: Run-dry protection (No water left in reservoir)
    if (waterLevel < 5.0) {
        Serial.println("[SAFETY] CRITICAL: Water reservoir empty! Emergency pump shutdown.");
        setPumpState(false);
        safetyTriggered = true;
        if (triggerWarning) {
            triggerWarning("CRITICAL: Pump shut down automatically - Water reservoir is empty!");
        }
        return;
    }

    // Safety 2: Pump blockage or dry-run protection (No flow detected after 10s of operation)
    if (activeDuration > 10000 && flowRate < 0.1) {
        Serial.println("[SAFETY] CRITICAL: Pump active but NO water flow detected! Pipe blocked or pump dry-running. Emergency shutdown.");
        setPumpState(false);
        safetyTriggered = true;
        if (triggerWarning) {
            triggerWarning("CRITICAL: Pump shut down automatically - No flow detected (possible pump lock/dry-run).");
        }
    }
}

// Clear safety lock
void resetSafetyLock() {
    safetyTriggered = false;
    Serial.println("[ACTUATOR] Safety lock reset.");
}

#endif // ACTUATORS_H

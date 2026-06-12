import os
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from sklearn.ensemble import RandomForestRegressor, RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

app = FastAPI(title="Smart Agriculture ML Services", version="1.0")

# Global Model Storage
models = {}
scalers = {}

# Pydantic Schemas for API Input Validation
class YieldInput(BaseModel):
    crop_type: str
    water_used_liters: float
    avg_soil_moisture: float
    avg_temperature: float
    growth_days: int

class IrrigationInput(BaseModel):
    crop_type: str
    current_moisture: float
    target_moisture: float
    forecast_temp: float
    forecast_humidity: float
    growth_days: int

class DiseaseInput(BaseModel):
    avg_temperature: float
    avg_humidity: float
    soil_moisture: float
    growth_days: int

def generate_synthetic_agri_datasets():
    """
    Generates a realistic agronomic dataset using biological properties.
    Moisture levels close to optimal (45-65%) and higher water availability 
    lead to optimal yields. High humidity and warmth trigger higher disease risks.
    """
    np.random.seed(42)
    num_samples = 1500
    
    # Generate random features
    temp = np.random.uniform(18.0, 38.0, num_samples)
    humidity = np.random.uniform(40.0, 95.0, num_samples)
    moisture = np.random.uniform(20.0, 85.0, num_samples)
    growth_days = np.random.randint(10, 110, num_samples)
    
    # Cumulative water used (Liters)
    water_used = growth_days * np.random.uniform(4.0, 8.0, num_samples)
    
    # 1. Yield Function: bell-curve around 50% moisture, affected by temp extremes
    optimal_moisture_penalty = -0.5 * (moisture - 50.0) ** 2
    temp_penalty = -2.0 * (temp - 26.0) ** 2
    water_factor = 12.0 * water_used / (growth_days + 1)
    
    base_yield = 4000.0 # base kg/hectare for tomato
    crop_yield = base_yield + optimal_moisture_penalty * 15.0 + temp_penalty * 8.0 + water_factor * 100.0
    # Add noise
    crop_yield += np.random.normal(0, 150, num_samples)
    crop_yield = np.clip(crop_yield, 800.0, 8500.0)
    
    # 2. Irrigation Volume Required: function of (target_moisture - current_moisture), temp, humidity
    irrigation_needed = (55.0 - moisture) * 12.0 + temp * 3.5 - humidity * 1.5
    irrigation_needed = np.clip(irrigation_needed, 0.0, 450.0)
    irrigation_needed += np.random.normal(0, 15, num_samples)
    irrigation_needed = np.clip(irrigation_needed, 0.0, 500.0)
    
    # 3. Disease Risk Score (0 - 100%): favored by high humidity (> 75%) and warm temperatures (24-32 C)
    humidity_factor = np.where(humidity > 70.0, (humidity - 70.0) * 2.2, 0.0)
    temp_factor = np.where((temp >= 22.0) & (temp <= 33.0), 20.0 - abs(temp - 28.0) * 2.5, 0.0)
    disease_risk = 10.0 + humidity_factor + temp_factor + (80.0 - moisture) * 0.15
    disease_risk = np.clip(disease_risk, 0.0, 100.0)
    disease_risk += np.random.normal(0, 5, num_samples)
    disease_risk = np.clip(disease_risk, 5.0, 98.0)
    
    df = pd.DataFrame({
        "temp": temp,
        "humidity": humidity,
        "moisture": moisture,
        "growth_days": growth_days,
        "water_used": water_used,
        "yield": crop_yield,
        "irrigation_needed": irrigation_needed,
        "disease_risk": disease_risk
    })
    return df

def train_ml_models():
    print("[ML TRAINER] Generating datasets and training Random Forest models...")
    df = generate_synthetic_agri_datasets()
    
    # Model 1: Yield Prediction (Regressor)
    # Features: water_used, moisture, temp, growth_days
    X_yield = df[["water_used", "moisture", "temp", "growth_days"]]
    y_yield = df["yield"]
    
    scaler_yield = StandardScaler()
    X_yield_scaled = scaler_yield.fit_transform(X_yield)
    
    model_yield = RandomForestRegressor(n_estimators=100, random_state=42)
    model_yield.fit(X_yield_scaled, y_yield)
    
    # Model 2: Irrigation Prediction (Regressor)
    # Features: moisture, temp, humidity, growth_days
    X_irrig = df[["moisture", "temp", "humidity", "growth_days"]]
    y_irrig = df["irrigation_needed"]
    
    scaler_irrig = StandardScaler()
    X_irrig_scaled = scaler_irrig.fit_transform(X_irrig)
    
    model_irrig = RandomForestRegressor(n_estimators=100, random_state=42)
    model_irrig.fit(X_irrig_scaled, y_irrig)
    
    # Model 3: Disease Severity Prediction (Regressor / Score)
    # Features: temp, humidity, moisture, growth_days
    X_disease = df[["temp", "humidity", "moisture", "growth_days"]]
    y_disease = df["disease_risk"]
    
    scaler_disease = StandardScaler()
    X_disease_scaled = scaler_disease.fit_transform(X_disease)
    
    model_disease = RandomForestRegressor(n_estimators=100, random_state=42)
    model_disease.fit(X_disease_scaled, y_disease)
    
    # Store models globally
    models["yield"] = model_yield
    models["irrigation"] = model_irrig
    models["disease"] = model_disease
    
    scalers["yield"] = scaler_yield
    scalers["irrigation"] = scaler_irrig
    scalers["disease"] = scaler_disease
    
    print("[ML TRAINER] All Random Forest models trained and loaded.")

@app.on_event("startup")
def startup_event():
    train_ml_models()

@app.get("/health")
def health():
    return {
        "status": "online",
        "models_loaded": list(models.keys())
    }

@app.post("/train")
def trigger_retrain():
    train_ml_models()
    return {"status": "success", "message": "Models retrained successfully."}

@app.post("/predict/yield")
def predict_yield(payload: YieldInput):
    if "yield" not in models:
        raise HTTPException(status_code=500, detail="Yield model not trained.")
        
    try:
        # Prepare inputs: ["water_used", "moisture", "temp", "growth_days"]
        input_data = np.array([[
            payload.water_used_liters,
            payload.avg_soil_moisture,
            payload.avg_temperature,
            payload.growth_days
        ]])
        
        scaled_input = scalers["yield"].transform(input_data)
        prediction = models["yield"].predict(scaled_input)[0]
        
        return {
            "predicted_yield_kg_per_hectare": round(float(prediction), 2),
            "inputs_received": payload.dict()
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/predict/irrigation")
def predict_irrigation(payload: IrrigationInput):
    if "irrigation" not in models:
        raise HTTPException(status_code=500, detail="Irrigation model not trained.")
        
    try:
        # Prepare inputs: ["moisture", "temp", "humidity", "growth_days"]
        input_data = np.array([[
            payload.current_moisture,
            payload.forecast_temp,
            payload.forecast_humidity,
            payload.growth_days
        ]])
        
        scaled_input = scalers["irrigation"].transform(input_data)
        prediction = models["irrigation"].predict(scaled_input)[0]
        
        return {
            "recommended_irrigation_liters": round(float(prediction), 2),
            "inputs_received": payload.dict()
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/predict/disease")
def predict_disease(payload: DiseaseInput):
    if "disease" not in models:
        raise HTTPException(status_code=500, detail="Disease model not trained.")
        
    try:
        # Prepare inputs: ["temp", "humidity", "moisture", "growth_days"]
        input_data = np.array([[
            payload.avg_temperature,
            payload.avg_humidity,
            payload.soil_moisture,
            payload.growth_days
        ]])
        
        scaled_input = scalers["disease"].transform(input_data)
        prediction = models["disease"].predict(scaled_input)[0]
        
        return {
            "predicted_disease_risk_percentage": round(float(prediction), 2),
            "inputs_received": payload.dict()
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)

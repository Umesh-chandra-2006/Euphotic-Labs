import os
import asyncio
import threading
import random
from datetime import datetime
from typing import List

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from database import connect_db, seed_database, get_all_dishes_list, collection

app = FastAPI(title="Euphotic Dishes Live Dashboard API")

# Enable CORS for React dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# WebSocket Connection Manager
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
        print(f"[WebSocket] Client connected. Total active: {len(self.active_connections)}")

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
            print(f"[WebSocket] Client disconnected. Total active: {len(self.active_connections)}")

    async def broadcast(self, message: dict):
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception as e:
                print(f"[WebSocket] Error broadcasting to client: {e}")

manager = ConnectionManager()

# Watcher Helpers
last_db_hash = ""

def get_db_hash(dishes: list) -> str:
    return "|".join(f"{d['dishId']}:{d['isPublished']}:{d['dishName']}" for d in dishes)

async def start_polling_watcher():
    global last_db_hash
    print("[Watcher] Starting Polling Watcher (checking every 1.5s)...")
    
    # Set initial state
    try:
        dishes = get_all_dishes_list()
        last_db_hash = get_db_hash(dishes)
    except Exception as e:
        print(f"[Watcher] Error getting initial DB state for polling: {e}")
        
    while True:
        await asyncio.sleep(1.5)
        try:
            dishes = get_all_dishes_list()
            current_hash = get_db_hash(dishes)
            
            if current_hash != last_db_hash:
                print("[Watcher] Direct database change detected via polling!")
                last_db_hash = current_hash
                await manager.broadcast({
                    "type": "ALL_DISHES",
                    "payload": dishes,
                    "source": "polling",
                    "timestamp": datetime.utcnow().isoformat() + "Z"
                })
        except Exception as e:
            print(f"[Watcher] Error polling database: {e}")

def change_stream_thread_func(loop):
    global last_db_hash
    print("[Watcher] Attempting Change Stream watcher...")
    try:
        with collection.watch() as stream:
            print("[Watcher] Change Stream active.")
            for change in stream:
                print(f"[Watcher] Change stream event: {change.get('operationType')}")
                dishes = get_all_dishes_list()
                last_db_hash = get_db_hash(dishes)
                
                # Broadcast back to main async loop
                asyncio.run_coroutine_threadsafe(
                    manager.broadcast({
                        "type": "ALL_DISHES",
                        "payload": dishes,
                        "source": "change-stream",
                        "timestamp": datetime.utcnow().isoformat() + "Z"
                    }),
                    loop
                )
    except Exception as e:
        print("[Watcher] Change Stream error (standalone DB detected). Falling back to Polling Watcher.")
        # Trigger async polling watcher in the main event loop
        asyncio.run_coroutine_threadsafe(start_polling_watcher(), loop)

# REST API Endpoints

# 1. Fetch all dishes
@app.get("/api/dishes")
def get_dishes():
    try:
        return get_all_dishes_list()
    except Exception as e:
        print(f"Error fetching dishes: {e}")
        raise HTTPException(status_code=500, detail="Internal server error fetching dishes")

# 2. Toggle published status
@app.post("/api/dishes/{dish_id}/toggle")
async def toggle_dish_status(dish_id: str):
    global last_db_hash
    try:
        dish = collection.find_one({"dishId": dish_id})
        if not dish:
            raise HTTPException(status_code=404, detail="Dish not found")
        
        new_status = not dish.get("isPublished", True)
        collection.update_one({"dishId": dish_id}, {"$set": {"isPublished": new_status}})
        
        print(f"[API] Toggled publish status for dish {dish_id} to {new_status}")
        
        # Refresh state and broadcast immediately to all clients
        dishes = get_all_dishes_list()
        last_db_hash = get_db_hash(dishes) # Prevent watcher double-broadcast
        
        await manager.broadcast({
            "type": "ALL_DISHES",
            "payload": dishes,
            "source": "api-toggle",
            "timestamp": datetime.utcnow().isoformat() + "Z"
        })
        
        # Clean dish data for return mapping
        dish["isPublished"] = new_status
        if "_id" in dish:
            del dish["_id"]
        return dish
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error toggling dish: {e}")
        raise HTTPException(status_code=500, detail="Internal server error toggling dish")

# 3. Simulator endpoint: triggers raw database update to test watcher
@app.post("/api/simulate-direct-update")
async def simulate_direct_update():
    try:
        dishes = get_all_dishes_list()
        if not dishes:
            raise HTTPException(status_code=400, detail="No dishes to update")
            
        target_dish = random.choice(dishes)
        new_status = not target_dish.get("isPublished", True)
        
        # Raw MongoDB update bypassing the normal REST flow
        collection.update_one({"dishId": target_dish["dishId"]}, {"$set": {"isPublished": new_status}})
        
        print(f"[Simulator] Simulated direct DB write on dish {target_dish['dishId']}: isPublished -> {new_status}")
        return {
            "success": True,
            "message": f"Simulated direct DB edit. Dish {target_dish['dishId']} ('{target_dish['dishName']}') toggled to {new_status}."
        }
    except Exception as e:
        print(f"Simulation error: {e}")
        raise HTTPException(status_code=500, detail="Simulation error")

# WebSockets Endpoint
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        # Immediately send current state to new client
        dishes = get_all_dishes_list()
        await websocket.send_json({
            "type": "ALL_DISHES",
            "payload": dishes,
            "source": "initial-connection",
            "timestamp": datetime.utcnow().isoformat() + "Z"
        })
        
        # Maintain connection open
        while True:
            # We don't expect client messages in this design, but we must read to keep connection alive
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        print(f"[WebSocket] Connection error: {e}")
        manager.disconnect(websocket)

# Startup Trigger
@app.on_event("startup")
async def startup_event():
    # 1. Connect database
    connect_db()
    
    # 2. Seed database if empty
    seed_database()
    
    # 3. Start Database Watcher Thread
    loop = asyncio.get_running_loop()
    watcher_thread = threading.Thread(target=change_stream_thread_func, args=(loop,), daemon=True)
    watcher_thread.start()

if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=5000, log_level="info")

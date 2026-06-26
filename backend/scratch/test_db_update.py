import os
from pymongo import MongoClient

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017/")
DB_NAME = "dish_db"
COLLECTION_NAME = "dishes"

def run():
    client = MongoClient(MONGODB_URI)
    try:
        db = client[DB_NAME]
        collection = db[COLLECTION_NAME]
        
        # Get dish with ID 1
        dish = collection.find_one({"dishId": "1"})
        if not dish:
            print("Dish with dishId 1 not found. Make sure the database is running and seeded.")
            return
            
        new_status = not dish.get("isPublished", True)
        print(f"Connected to MongoDB directly.")
        print(f"Directly updating dishId 1 ('{dish['dishName']}') to isPublished: {new_status}")
        
        # Update directly bypassing the FastAPI server
        collection.update_one({"dishId": "1"}, {"$set": {"isPublished": new_status}})
        print("Update complete. The React dashboard should reflect the change in real-time within 1.5s.")
    except Exception as e:
        print(f"Error occurred: {e}")
    finally:
        client.close()

if __name__ == "__main__":
    run()

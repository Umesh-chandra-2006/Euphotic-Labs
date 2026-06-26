import os
import json
from pymongo import MongoClient

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://127.0.0.1:27017/")
DB_NAME = "dish_db"
COLLECTION_NAME = "dishes"

client = MongoClient(MONGODB_URI)
db = client[DB_NAME]
collection = db[COLLECTION_NAME]

def connect_db():
    try:
        # Check connection
        client.admin.command('ping')
        print(f"MongoDB connected successfully to: {MONGODB_URI}")
    except Exception as e:
        print(f"MongoDB connection error: {e}")
        raise e

def seed_database():
    try:
        # Check if empty
        if collection.count_documents({}) == 0:
            print("Database is empty. Seeding database with initial dishes...")
            # Load from dishes.json in root
            root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            dishes_json_path = os.path.join(root_dir, "dishes.json")
            
            if os.path.exists(dishes_json_path):
                with open(dishes_json_path, "r", encoding="utf-8") as f:
                    initial_data = json.load(f)
                    
                formatted_data = []
                for dish in initial_data:
                    formatted_data.append({
                        "dishId": str(dish["dishId"]),
                        "dishName": dish["dishName"],
                        "imageUrl": dish["imageUrl"],
                        "isPublished": dish.get("isPublished", True)
                    })
                
                collection.insert_many(formatted_data)
                print(f"Database seeded successfully with {len(formatted_data)} dishes.")
            else:
                print(f"[Seed Warning] dishes.json not found at {dishes_json_path}. Skipping seed.")
        else:
            print("Database already has data. Skipping seed.")
    except Exception as e:
        print(f"Error seeding database: {e}")

def get_all_dishes_list():
    dishes = list(collection.find({}, {"_id": 0}))
    # Sort by numeric dishId if possible, else string
    try:
        dishes.sort(key=lambda x: int(x["dishId"]))
    except ValueError:
        dishes.sort(key=lambda x: x["dishId"])
    return dishes

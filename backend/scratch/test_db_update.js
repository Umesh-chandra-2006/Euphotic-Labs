const { MongoClient } = require('mongodb');

const uri = 'mongodb://127.0.0.1:27017';
const dbName = 'dish_db';

async function run() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    console.log('Connected to MongoDB directly.');
    const db = client.db(dbName);
    const collection = db.collection('dishes');

    // Get dish with ID 1
    const dish = await collection.findOne({ dishId: '1' });
    if (!dish) {
      console.log('Dish with dishId 1 not found. Make sure the backend server is running and database is seeded.');
      return;
    }

    const newStatus = !dish.isPublished;
    console.log(`Directly updating dishId 1 ('${dish.dishName}') to isPublished: ${newStatus}`);
    
    // Perform direct DB update bypassing Express API
    await collection.updateOne({ dishId: '1' }, { $set: { isPublished: newStatus } });
    console.log('Update complete. The React dashboard should reflect the change in real-time within 1.5s.');
  } catch (err) {
    console.error('Error occurred:', err);
  } finally {
    await client.close();
  }
}

run();

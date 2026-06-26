const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { connectDB, Dish, seedDatabase } = require('./database/db');

// Load environment variables
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS for frontend development server
app.use(cors({
  origin: '*', // Allow all origins for the assignment
  methods: ['GET', 'POST', 'PATCH']
}));

app.use(express.json());

// Helper to broadcast messages to all connected WebSocket clients
const broadcast = (wss, data) => {
  const message = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
};

// Database Watcher (Change Streams with Polling fallback)
let lastDbStateHash = '';

function getDbStateHash(dishes) {
  // Generate a simple state fingerprint of the collection
  return dishes.map(d => `${d.dishId}:${d.isPublished}:${d.dishName}`).join('|');
}

async function startDbWatcher(wss) {
  console.log('[Watcher] Initializing Database Watcher...');
  
  let pollingStarted = false;
  const triggerPolling = () => {
    if (!pollingStarted) {
      pollingStarted = true;
      startPolling(wss);
    }
  };
  
  try {
    const changeStream = Dish.watch();
    
    changeStream.on('change', async (change) => {
      console.log(`[Watcher] Change stream event: ${change.operationType}`);
      const dishes = await Dish.find().sort({ dishId: 1 });
      lastDbStateHash = getDbStateHash(dishes);
      
      broadcast(wss, { 
        type: 'ALL_DISHES', 
        payload: dishes, 
        source: 'change-stream',
        timestamp: new Date().toISOString()
      });
    });

    changeStream.on('error', (err) => {
      console.log('[Watcher] Change Stream error (standalone DB detected). Falling back to Polling Watcher.');
      changeStream.close();
      triggerPolling();
    });

    console.log('[Watcher] Change Stream initiated.');
  } catch (error) {
    console.log('[Watcher] Failed to initialize Change Stream. Falling back to Polling Watcher.');
    triggerPolling();
  }
}

function startPolling(wss) {
  console.log('[Watcher] Starting Polling Watcher (checking every 1.5s)...');
  
  // Set initial hash
  Dish.find().sort({ dishId: 1 }).then(dishes => {
    lastDbStateHash = getDbStateHash(dishes);
  }).catch(e => {
    console.error('[Watcher] Failed to get initial DB state for polling:', e);
  });

  setInterval(async () => {
    try {
      const dishes = await Dish.find().sort({ dishId: 1 });
      const currentHash = getDbStateHash(dishes);
      
      if (currentHash !== lastDbStateHash) {
        console.log('[Watcher] Direct database change detected via polling!');
        lastDbStateHash = currentHash;
        broadcast(wss, { 
          type: 'ALL_DISHES', 
          payload: dishes, 
          source: 'polling',
          timestamp: new Date().toISOString()
        });
      }
    } catch (error) {
      console.error('[Watcher] Error polling database:', error);
    }
  }, 1500);
}

// REST API Endpoints

// 1. Get all dishes
app.get('/api/dishes', async (req, res) => {
  try {
    const dishes = await Dish.find().sort({ dishId: 1 });
    res.json(dishes);
  } catch (error) {
    console.error('Error fetching dishes:', error);
    res.status(500).json({ error: 'Server error fetching dishes' });
  }
});

// 2. Toggle isPublished status
app.post('/api/dishes/:dishId/toggle', async (req, res) => {
  try {
    const { dishId } = req.params;
    const dish = await Dish.findOne({ dishId });
    
    if (!dish) {
      return res.status(404).json({ error: 'Dish not found' });
    }
    
    dish.isPublished = !dish.isPublished;
    await dish.save();
    
    console.log(`[API] Toggled publish status for dish ${dishId} to ${dish.isPublished}`);
    
    // Fetch updated list and broadcast immediately to keep UI in sync instantly
    const dishes = await Dish.find().sort({ dishId: 1 });
    lastDbStateHash = getDbStateHash(dishes); // Prevent watcher double-broadcast
    
    broadcast(wss, { 
      type: 'ALL_DISHES', 
      payload: dishes, 
      source: 'api-toggle',
      timestamp: new Date().toISOString()
    });
    
    res.json(dish);
  } catch (error) {
    console.error('Error toggling dish status:', error);
    res.status(500).json({ error: 'Server error toggling dish status' });
  }
});

// 3. Simulation endpoint: Modifies the DB directly to trigger the database watcher
app.post('/api/simulate-direct-update', async (req, res) => {
  try {
    const dishes = await Dish.find();
    if (dishes.length === 0) {
      return res.status(400).json({ error: 'No dishes to update' });
    }
    
    // Pick a random dish and toggle its status directly in the DB using raw write
    const randomIndex = Math.floor(Math.random() * dishes.length);
    const targetDish = dishes[randomIndex];
    const newStatus = !targetDish.isPublished;
    
    // We use findOneAndUpdate bypassing the mongoose save middleware/hooks
    // to simulate a direct db script or administrator update
    await Dish.updateOne({ dishId: targetDish.dishId }, { $set: { isPublished: newStatus } });
    
    console.log(`[Simulator] Simulated direct DB write on dish ${targetDish.dishId}: isPublished -> ${newStatus}`);
    res.json({ 
      success: true, 
      message: `Simulated direct DB edit. Dish ${targetDish.dishId} ('${targetDish.dishName}') toggled to ${newStatus}. Watcher will broadcast shortly.` 
    });
  } catch (error) {
    console.error('Simulation error:', error);
    res.status(500).json({ error: 'Simulation error' });
  }
});

// Create HTTP Server
const server = http.createServer(app);

// Integrate WebSocket Server
const wss = new WebSocket.Server({ server });

wss.on('connection', async (ws) => {
  console.log('[WebSocket] New client connected');
  
  // Immediately send current database state to the new client
  try {
    const dishes = await Dish.find().sort({ dishId: 1 });
    ws.send(JSON.stringify({ 
      type: 'ALL_DISHES', 
      payload: dishes, 
      source: 'initial-connection',
      timestamp: new Date().toISOString()
    }));
  } catch (error) {
    console.error('[WebSocket] Error sending initial data:', error);
  }
  
  ws.on('close', () => {
    console.log('[WebSocket] Client disconnected');
  });
});

// Start DB connection, Seed and Listen
const run = async () => {
  // Connect to MongoDB
  await connectDB();
  
  // Seed database from local dishes.json if empty
  const dishesJsonPath = path.join(__dirname, '../dishes.json');
  try {
    if (fs.existsSync(dishesJsonPath)) {
      const rawData = fs.readFileSync(dishesJsonPath, 'utf8');
      const initialData = JSON.parse(rawData);
      await seedDatabase(initialData);
    } else {
      console.warn(`[Seed Warning] dishes.json not found at ${dishesJsonPath}. Skipping seeding.`);
    }
  } catch (error) {
    console.error('Error seeding database:', error);
  }
  
  // Start the database file watcher
  await startDbWatcher(wss);
  
  // Start Server
  server.listen(PORT, () => {
    console.log(`[Server] Express & WebSockets running on port ${PORT}`);
  });
};

run();

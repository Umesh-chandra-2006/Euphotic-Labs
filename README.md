# Dish Management Dashboard with Real-Time Sync

A full-stack web application to display and manage dish information, featuring a MongoDB database, a Python FastAPI REST API backend, live WebSocket synchronization, and a premium React-based admin dashboard.

## Features

1. **MongoDB Integration**: Stores dish information (`dishId`, `dishName`, `imageUrl`, and `isPublished`).
2. **REST API (Python FastAPI)**:
   - `GET /api/dishes`: Fetches all dishes sorted by ID.
   - `POST /api/dishes/{dishId}/toggle`: Toggles the `isPublished` status.
3. **Admin Dashboard (React + Vite)**:
   - High-fidelity dark mode user interface.
   - Live WebSocket connection status indicator.
   - Beautiful custom switch components and badges.
4. **Real-Time Synchronization (Bonus)**:
   - When a dish status is toggled in one browser window, all other open dashboards update instantly.
   - If the database is updated directly (e.g. via a script or MongoDB tool bypassing the REST API), the backend's real-time watcher detects the modification and pushes the updates to all active clients.
   - Contains a built-in simulation panel in the UI and a command-line script to test direct database updates.

## Prerequisites

- **Python** (v3.9 or higher)
- **Node.js** (v18 or higher, required for running the React dev server)
- **MongoDB** (Running locally on the standard port `27017`)

## Project Structure

```
Euphotic-Labs/
├── backend/
│   ├── database.py          # MongoDB seeding & connection
│   ├── main.py              # FastAPI server & WebSocket watcher
│   ├── scratch/
│   │   └── test_db_update.py # Direct DB update Python script
│   └── requirements.txt     # Python backend dependencies
├── frontend/
│   ├── src/
│   │   ├── App.jsx          # React app entry
│   │   ├── index.css        # CSS Design System
│   │   └── main.jsx
│   ├── index.html           # HTML entry (fonts & SEO metadata)
│   └── package.json         # Frontend dependencies
├── dishes.json              # Initial dataset
├── package.json             # Root runner package
└── README.md
```

## Getting Started

### 1. Install Dependencies

You can install dependencies for both the frontend (npm) and backend (pip) with a single command from the project root:

```bash
npm run install-all
```

### 2. Start the Servers

Start both the backend FastAPI server and frontend React Vite dev server concurrently by running:

```bash
npm run dev
```

The application will be available at:
- **Frontend Dashboard**: [http://localhost:5173](http://localhost:5173)
- **Backend API**: [http://localhost:5000](http://localhost:5000)

## Verifying Real-Time Sync

### Test Case A: Cross-Window Synchronization
1. Open [http://localhost:5173](http://localhost:5173) in two separate browser windows side-by-side.
2. Toggle the publish switch on any dish in Window A.
3. Observe that Window B updates immediately in real-time.

### Test Case B: Direct Database Write Synchronization
1. Keep the frontend dashboard open in your browser.
2. Run the simulation script directly from a new terminal window:
   ```bash
   python backend/scratch/test_db_update.py
   ```
3. Observe the console output showing a direct update in MongoDB.
4. Watch the dashboard; the target dish will immediately toggle, highlight itself with a flashing green border, and trigger a sync toast notification!
5. Alternatively, click the **Simulate Direct DB Edit** button in the dashboard's side panel to achieve the same result.

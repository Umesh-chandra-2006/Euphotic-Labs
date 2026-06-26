import React, { useState, useEffect, useRef } from 'react';
import { 
  ChefHat, 
  Wifi, 
  WifiOff, 
  Database, 
  Play, 
  CheckCircle2, 
  Info, 
  AlertCircle,
  ExternalLink,
  RefreshCw
} from 'lucide-react';

function App() {
  const [dishes, setDishes] = useState([]);
  const [isConnected, setIsConnected] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [highlightedDishId, setHighlightedDishId] = useState(null);
  const [simulating, setSimulating] = useState(false);
  
  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const dishesRef = useRef([]);

  // Sync the mutable ref with current dishes state
  useEffect(() => {
    dishesRef.current = dishes;
  }, [dishes]);
  
  // Custom toast notification trigger
  const addToast = (type, title, message) => {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, type, title, message }]);
    
    // Auto-remove toast after 4 seconds
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  // Fetch initial dishes via REST API
  const fetchDishes = async () => {
    try {
      const response = await fetch('http://localhost:5000/api/dishes');
      if (!response.ok) throw new Error('Failed to fetch dishes');
      const data = await response.json();
      setDishes(data);
    } catch (error) {
      console.error('REST API Error:', error);
      addToast('error', 'API Connection Error', 'Failed to retrieve dishes list.');
    }
  };

  // Setup WebSocket connection
  const connectWebSocket = () => {
    console.log('Connecting to WebSocket server...');
    const ws = new WebSocket('ws://localhost:5000/ws');
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('WebSocket connected.');
      setIsConnected(true);
      addToast('success', 'Real-Time Sync Online', 'Connected to the backend websocket service.');
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        console.log('Received WebSocket message:', message);

        if (message.type === 'ALL_DISHES') {
          const newDishes = message.payload;
          const currentDishes = dishesRef.current;
          
          // Check if this update changed any dish published status compared to local state
          // to trigger custom animations and notification toasts
          if (currentDishes.length > 0) {
            newDishes.forEach((newDish) => {
              const oldDish = currentDishes.find((d) => d.dishId === newDish.dishId);
              if (oldDish && oldDish.isPublished !== newDish.isPublished) {
                // Determine source of update to customize notification
                const sourceText = message.source === 'api-toggle' 
                  ? 'via Dashboard Toggle' 
                  : 'directly in Database (Sync)';
                
                // Highlight the changed dish card
                setHighlightedDishId(newDish.dishId);
                setTimeout(() => setHighlightedDishId(null), 1500);

                // Show toast
                const statusStr = newDish.isPublished ? 'Published' : 'Unpublished';
                addToast(
                  message.source === 'api-toggle' ? 'info' : 'success', 
                  `Dish Status Updated`, 
                  `'${newDish.dishName}' is now ${statusStr} (${sourceText}).`
                );
              }
            });
          }

          setDishes(newDishes);
        }
      } catch (err) {
        console.error('Error parsing WebSocket message:', err);
      }
    };

    ws.onclose = () => {
      console.log('WebSocket connection closed.');
      setIsConnected(false);
      
      // Auto reconnect after 3 seconds
      reconnectTimeoutRef.current = setTimeout(() => {
        connectWebSocket();
      }, 3000);
    };

    ws.onerror = (error) => {
      console.error('WebSocket Error:', error);
      ws.close();
    };
  };

  useEffect(() => {
    // Initial fetch on mount
    fetchDishes();
    
    // Connect WebSocket
    connectWebSocket();

    return () => {
      if (wsRef.current) wsRef.current.close();
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
    };
  }, []); // Run only once on mount

  // Toggle publish status of a dish via REST API
  const handleTogglePublish = async (dishId, currentStatus, dishName) => {
    try {
      // Optimistic Update for smoother switch feel
      setDishes(prev => prev.map(dish => 
        dish.dishId === dishId ? { ...dish, isPublished: !currentStatus } : dish
      ));

      const response = await fetch(`http://localhost:5000/api/dishes/${dishId}/toggle`, {
        method: 'POST',
      });
      
      if (!response.ok) {
        throw new Error('Failed to toggle publish status');
      }
      
      const updatedDish = await response.json();
      console.log('Toggled successfully:', updatedDish);
    } catch (error) {
      console.error('Error toggling dish:', error);
      addToast('error', 'Update Failed', `Could not update status for ${dishName}.`);
      // Revert optimistic update
      fetchDishes();
    }
  };

  // Trigger Direct DB Update Simulation
  const handleSimulateDirectUpdate = async () => {
    if (simulating) return;
    setSimulating(true);
    addToast('info', 'Simulation Started', 'Sending direct MongoDB write request...');
    
    try {
      const response = await fetch('http://localhost:5000/api/simulate-direct-update', {
        method: 'POST'
      });
      
      if (!response.ok) throw new Error('Simulation failed');
      const data = await response.json();
      console.log('Simulation response:', data);
    } catch (error) {
      console.error('Simulation error:', error);
      addToast('error', 'Simulation Failed', 'Could not run the database update simulation.');
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="app-container">
      {/* Top Header */}
      <header className="glass-panel header-panel">
        <div className="logo-section">
          <ChefHat size={32} color="#6366f1" />
          <div>
            <h1>Euphotic Dishes</h1>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Admin Live Control Panel</span>
          </div>
        </div>

        <div className="status-badge" id="conn-status">
          <span className={`pulse-dot ${isConnected ? 'connected' : 'disconnected'}`}></span>
          <span>{isConnected ? 'Real-Time Sync: Online' : 'Offline (Reconnecting...)'}</span>
        </div>
      </header>

      {/* Main Grid content */}
      <main className="dashboard-grid">
        {/* Dishes list Section */}
        <section className="glass-panel" style={{ padding: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
            <h2 style={{ fontSize: '1.4rem', fontWeight: 600 }}>Available Dishes</h2>
            <button 
              className="btn btn-outline" 
              style={{ width: 'auto', padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
              onClick={fetchDishes}
            >
              <RefreshCw size={14} /> Refresh List
            </button>
          </div>

          {dishes.length === 0 ? (
            <div className="empty-state">
              <ChefHat size={48} color="var(--text-muted)" style={{ opacity: 0.5 }} />
              <p>No dishes found. Make sure the database is running and seeded.</p>
            </div>
          ) : (
            <div className="dishes-grid">
              {dishes.map((dish) => {
                const isHighlighted = highlightedDishId === dish.dishId;
                return (
                  <div 
                    key={dish.dishId} 
                    className={`glass-panel dish-card ${isHighlighted ? 'flash-update' : ''}`}
                    onClick={() => handleTogglePublish(dish.dishId, dish.isPublished, dish.dishName)}
                    id={`dish-card-${dish.dishId}`}
                  >
                    <div className="dish-image-container">
                      <img 
                        src={dish.imageUrl} 
                        alt={dish.dishName} 
                        className="dish-image"
                        loading="lazy"
                      />
                    </div>
                    
                    <div className="dish-details">
                      <div className="dish-info">
                        <h3>{dish.dishName}</h3>
                        <span className="dish-id-badge">ID: {dish.dishId}</span>
                      </div>
                      
                      <div className="dish-actions" onClick={(e) => e.stopPropagation()}>
                        <span className={`status-pill ${dish.isPublished ? 'published' : 'draft'}`}>
                          <span style={{ 
                            width: '6px', 
                            height: '6px', 
                            borderRadius: '50%', 
                            backgroundColor: dish.isPublished ? 'var(--success)' : 'var(--warning)' 
                          }}></span>
                          {dish.isPublished ? 'Published' : 'Draft'}
                        </span>
                        
                        <label className="switch" title="Toggle Publish Status">
                          <input 
                            type="checkbox" 
                            checked={dish.isPublished}
                            onChange={() => handleTogglePublish(dish.dishId, dish.isPublished, dish.dishName)}
                            id={`switch-${dish.dishId}`}
                          />
                          <span className="slider"></span>
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Sidebar Controls Panel */}
        <section className="glass-panel simulator-panel">
          <div>
            <h2>
              <Database size={20} color="#a855f7" />
              Direct DB Sync
            </h2>
            <div style={{ marginTop: '0.75rem' }} className="simulator-description">
              This dashboard implements full real-time synchronization. Changes made directly inside the MongoDB database (bypassing the Express REST API) are detected by the backend watcher and broadcasted instantly to all active clients.
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--bg-card-border)', paddingTop: '1.25rem' }}>
            <h3 style={{ fontSize: '0.95rem', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--accent)' }}></span>
              Test Direct Writes
            </h3>
            <p className="simulator-description" style={{ marginBottom: '1rem' }}>
              Click the button below to trigger a random state flip directly in MongoDB. Within 1.5 seconds, the backend watcher will sync the change.
            </p>
            
            <button 
              className="btn btn-primary" 
              onClick={handleSimulateDirectUpdate}
              disabled={simulating}
              id="btn-simulate"
            >
              <Play size={16} />
              {simulating ? 'Simulating...' : 'Simulate Direct DB Edit'}
            </button>
          </div>

          <div style={{ borderTop: '1px solid var(--bg-card-border)', paddingTop: '1.25rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <span style={{ fontWeight: 600, display: 'block', marginBottom: '0.35rem' }}>To test from Terminal:</span>
            <code style={{ 
              display: 'block', 
              padding: '0.5rem', 
              background: 'rgba(0,0,0,0.3)', 
              borderRadius: '6px', 
              fontFamily: 'monospace',
              fontSize: '0.75rem',
              wordBreak: 'break-all'
            }}>
              python backend/scratch/test_db_update.py
            </code>
          </div>
        </section>
      </main>

      {/* Toast Notification Container */}
      <div className="toast-container">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.type}`} id={`toast-${toast.id}`}>
            {toast.type === 'success' && <CheckCircle2 size={18} color="var(--success)" />}
            {toast.type === 'info' && <Info size={18} color="var(--primary)" />}
            {toast.type === 'error' && <AlertCircle size={18} color="var(--error)" />}
            
            <div className="toast-content">
              <span className="toast-title">{toast.title}</span>
              <span className="toast-message">{toast.message}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;

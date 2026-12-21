import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './tv/App';
import { migrateLegacyStorage } from './tv/native-input';
import { startPresence } from './tv/presence';
import { startSync } from './features/sync/sync-service';
import { startHealth } from './features/player/shared-health';

migrateLegacyStorage();
startPresence();
startSync();
startHealth();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

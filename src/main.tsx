import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './tv/App';
import { migrateLegacyStorage } from './tv/native-input';

migrateLegacyStorage();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Entry point for the build inside the WordPress plugin (vite.wp.config.ts).
// The plugin's admin page has <div id="sw-app"> and sets window.SessionWitnessWP.
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const root = document.getElementById('sw-app');
if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

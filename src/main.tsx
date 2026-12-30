import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import './editor/workspace.css';
import { isWindows } from './shortcuts';

if (isWindows) document.documentElement.classList.add('windows');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

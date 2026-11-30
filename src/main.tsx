import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './theme.css';
import './desktop.css';
import './radio.css';
import './lungta.css';
import './motion.css';
import './features.css';
import './animate.css';
import './mobile.css';
import './motion';
import App from './App';
import { boot } from './data/store';

const root = document.getElementById('root')!;
function start() {
  root.innerHTML = '<p class="boot-msg">Loading ZangTi Fayul…</p>';
  boot().then(
    () => createRoot(root).render(<StrictMode><App /></StrictMode>),
    () => {
      root.innerHTML = '<div class="boot-msg"><p>Could not reach the ZangTi Fayul server.</p><button class="btn primary">Try again</button></div>';
      root.querySelector('button')!.addEventListener('click', start);
    },
  );
}
start();
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {});

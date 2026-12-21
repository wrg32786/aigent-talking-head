// The new Studio page (studio.html). The server sends it for / only behind the switch (?ui=next, or STUDIO_UI=next);
// otherwise / is the chat page (static/chat.html) as before.
import { createRoot } from 'react-dom/client';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/theme-neutral/theme.css';
import './shell.css';
import './board.css';
import './point.css';
import './drawers.css';
import { App } from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);

import {createRoot} from 'react-dom/client';
import {App} from './App';
import {connect} from './data/cloud';
import {flush} from './data/store';
import icons from './ui/icons.js';
import './styles/index.css';

document.getElementById('icons')!.innerHTML = icons;
window.addEventListener('pagehide',flush);
createRoot(document.getElementById('app')!).render(<App/>);
connect();
if (__OFFLINE__ && 'serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(() => { /* fica sem modo sem rede */ });
declare const __OFFLINE__: boolean;

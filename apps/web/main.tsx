import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/catalog.css';
import './styles/responsive.css';
import App from './App';

const container = document.getElementById('root')!;
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);
if (container.hasChildNodes() && ['', '#/', '#/home'].includes(location.hash)) {
  hydrateRoot(container, app);
} else {
  createRoot(container).render(app);
}

import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Anomalias from './pages/Anomalias.jsx';
import EnVivo from './pages/EnVivo.jsx';
import Paradas from './pages/Paradas.jsx';
import Resumen from './pages/Resumen.jsx';
import Viaje from './pages/Viaje.jsx';
import 'leaflet/dist/leaflet.css';
import './styles/tokens.css';
import './styles/base.css';
import { ThemeProvider } from './theme/ThemeProvider.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeProvider>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<EnVivo />} />
            <Route path="temporada" element={<Resumen />} />
            <Route path="viaje" element={<Viaje />} />
            <Route path="paradas" element={<Paradas />} />
            <Route path="anomalias" element={<Anomalias />} />
          </Route>
        </Routes>
      </HashRouter>
    </ThemeProvider>
  </React.StrictMode>,
);

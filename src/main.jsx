import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { izlemeyiBaslat } from './config/observability.js'

// Render'dan ÖNCE: kurulumdan önce atılan bir hata yakalanamaz. `await`
// edilmiyor — izleme kurulumu ilk boyamayı bekletmemeli; Sentry kendi
// yüklenmesinden önceki hataları da yakalıyor.
izlemeyiBaslat()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

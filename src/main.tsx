import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './styles/index.css'
import { DataProvider } from './context/DataContext'
import ErrorBoundary from './components/ErrorBoundary'

// Render errors are caught by ErrorBoundary (a message + Reload button). Errors outside
// rendering (event handlers, async code) are only logged: they used to replace the
// whole page, which turned harmless background failures into a blank site.
window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled promise rejection:', event.reason);
});

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Failed to find the root element');

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <DataProvider>
        <App />
      </DataProvider>
    </ErrorBoundary>
  </React.StrictMode>,
)

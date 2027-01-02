import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './context/AuthContext';
import { AgencyProvider } from './context/AgencyContext';
import AppRoutes from './routes/AppRoutes';
import ConfirmIdentity from './components/common/ConfirmIdentity';
import PageHead from './components/common/PageHead';
import ScrollManager from './components/common/ScrollManager';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AgencyProvider>
          <ScrollManager />
          <PageHead />
          <AppRoutes />
          <ConfirmIdentity />
          <Toaster
            position="top-right"
            toastOptions={{
              duration: 4000,
              style: {
                fontSize: '0.875rem',
              },
            }}
          />
        </AgencyProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

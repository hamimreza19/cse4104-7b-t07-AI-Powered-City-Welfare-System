import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import ProfilePage from './pages/ProfilePage';
import WaterloggingPage from './pages/WaterloggingPage';
import CityReportsPage from './pages/CityReportsPage';
import ElectricityPage from './pages/ElectricityPage';
import LostFoundPage from './pages/LostFoundPage';
import AiAssistantPage from './pages/AiAssistantPage';
import AdminPanelPage from './pages/AdminPanelPage';

export default function App() {
  return (
    <LanguageProvider>
      <AuthProvider>
        <BrowserRouter>
          <Navbar />
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/waterlogging" element={<WaterloggingPage />} />
            <Route path="/electricity" element={<ElectricityPage />} />
            <Route path="/lost-found" element={<LostFoundPage />} />

            <Route path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/city-reports"
              element={
                <ProtectedRoute>
                  <CityReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/ai-assistant"
              element={
                <ProtectedRoute>
                  <AiAssistantPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['moderator', 'administrator']}>
                  <AdminPanelPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="*"
              element={
                <div className="mx-auto flex min-h-[60vh] max-w-7xl flex-col items-center justify-center px-4 text-center">
                  <h1 className="text-5xl font-extrabold text-emerald-900">404</h1>
                  <p className="mt-3 text-gray-600">This page could not be found.</p>
                </div>
              }
            />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
  );
}

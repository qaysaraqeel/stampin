import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import './base.css'
import Loading from './components/Loading'
import Masuk from './pages/masuk/Masuk'

// Loaded on demand, so visitors of the other pages do not download the dashboard.
const Dashboard = lazy(() => import('./pages/dashboard/Dashboard'))
const Overview = lazy(() => import('./pages/overview/Overview'))
const Activity = lazy(() => import('./pages/activity/Activity'))
const Analytics = lazy(() => import('./pages/analytics/Analytics'))
const Campaigns = lazy(() => import('./pages/campaigns/Campaigns'))
const Settings = lazy(() => import('./pages/settings/Settings'))
const Program = lazy(() => import('./pages/program/Program'))
const Admin = lazy(() => import('./pages/admin/Admin'))
const Daftar = lazy(() => import('./pages/daftar/Daftar'))
const Pelanggan = lazy(() => import('./pages/pelanggan/Pelanggan'))
const Members = lazy(() => import('./pages/members/Members'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/masuk" element={<Masuk />} />
        <Route path="/daftar" element={<Daftar />} />
        <Route path="/dashboard" element={<Dashboard />}>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<Overview />} />
          <Route path="members" element={<Members />} />
          <Route path="program" element={<Program />} />
          <Route path="activity" element={<Activity />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="campaigns" element={<Campaigns />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/dashboard/overview" replace />} />
        </Route>
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/:slug/m/:token" element={<Pelanggan />} />
        <Route path="*" element={<Navigate to="/masuk" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
)

import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { isConfigured } from '@/lib/env'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { SettingsProvider } from '@/context/SettingsContext'
import { ToastProvider } from '@/context/ToastContext'
import { Layout } from '@/components/Layout'
import { LoadingBlock } from '@/components/States'
import { SetupRequired } from '@/pages/SetupRequired'
import { Login } from '@/pages/Login'
import { Dashboard } from '@/pages/Dashboard'
import { Merchants } from '@/pages/Merchants'
import { MerchantDetail } from '@/pages/MerchantDetail'
import { Products } from '@/pages/Products'
import { Orders } from '@/pages/Orders'
import { OrderDetail } from '@/pages/OrderDetail'
import { Payments } from '@/pages/Payments'
import { Messages } from '@/pages/Messages'
import { Reports } from '@/pages/Reports'
import { Settings } from '@/pages/Settings'

function AuthenticatedApp() {
  const { session, loading } = useAuth()

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <LoadingBlock label="Signing you in…" />
      </div>
    )
  }

  if (!session) return <Login />

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="merchants" element={<Merchants />} />
        <Route path="merchants/:id" element={<MerchantDetail />} />
        <Route path="products" element={<Products />} />
        <Route path="orders" element={<Orders />} />
        <Route path="orders/:id" element={<OrderDetail />} />
        <Route path="payments" element={<Payments />} />
        <Route path="messages" element={<Messages />} />
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  // Without Supabase credentials nothing can load, so say so plainly instead of
  // showing a login form that could never work.
  if (!isConfigured) return <SetupRequired />

  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <SettingsProvider>
            <AuthenticatedApp />
          </SettingsProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

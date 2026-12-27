import { Route, Routes } from 'react-router-dom';
import PublicLayout from '../components/layout/PublicLayout';
import CustomerLayout from '../components/layout/CustomerLayout';
import AdminSidebarLayout from '../components/layout/AdminSidebarLayout';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';

import HomePage from '../pages/public/HomePage';
import ServicesPage from '../pages/public/ServicesPage';
import ContactPage from '../pages/public/ContactPage';
import PolicyPage from '../pages/public/PolicyPage';
import NotFoundPage from '../pages/public/NotFoundPage';

import LoginPage from '../pages/auth/LoginPage';
import RegisterPage from '../pages/auth/RegisterPage';
import VerifyEmailPage from '../pages/auth/VerifyEmailPage';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '../pages/auth/ResetPasswordPage';

import CustomerDashboardPage from '../pages/customer/CustomerDashboardPage';
import NewBookingPage from '../pages/customer/NewBookingPage';
import MyBookingsPage from '../pages/customer/MyBookingsPage';
import BookingDetailsPage from '../pages/customer/BookingDetailsPage';
import MyTicketsPage from '../pages/customer/MyTicketsPage';
import NotificationsPage from '../pages/customer/NotificationsPage';
import ProfilePage from '../pages/customer/ProfilePage';

import AdminDashboardPage from '../pages/admin/AdminDashboardPage';
import AdminBookingsPage from '../pages/admin/AdminBookingsPage';
import AdminBookingDetailPage from '../pages/admin/AdminBookingDetailPage';
import AdminCustomersPage from '../pages/admin/AdminCustomersPage';
import AdminQuotationsPage from '../pages/admin/AdminQuotationsPage';
import AdminPaymentsPage from '../pages/admin/AdminPaymentsPage';
import AdminTicketsPage from '../pages/admin/AdminTicketsPage';
import AdminSettingsPage from '../pages/admin/AdminSettingsPage';
import AdminManagementPage from '../pages/admin/AdminManagementPage';
import AdminReportsPage from '../pages/admin/AdminReportsPage';
import AdminActivityLogsPage from '../pages/admin/AdminActivityLogsPage';

export default function AppRoutes() {
  return (
    <Routes>
      {/* Public & Auth Routes */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/services" element={<ServicesPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/terms" element={<PolicyPage type="terms" />} />
        <Route path="/privacy" element={<PolicyPage type="privacy" />} />
        <Route path="/refund-and-cancellation" element={<PolicyPage type="refund" />} />

        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Route>

      {/* Customer Routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<RoleRoute allowedRoles={['customer']} />}>
          <Route path="/customer" element={<CustomerLayout />}>
            <Route index element={<CustomerDashboardPage />} />
            <Route path="bookings/new" element={<NewBookingPage />} />
            <Route path="bookings" element={<MyBookingsPage />} />
            <Route path="bookings/:id" element={<BookingDetailsPage />} />
            <Route path="tickets" element={<MyTicketsPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
        </Route>

        {/* Admin Routes */}
        <Route element={<RoleRoute allowedRoles={['admin']} />}>
          <Route path="/admin" element={<AdminSidebarLayout />}>
            <Route index element={<AdminDashboardPage />} />
            <Route path="bookings" element={<AdminBookingsPage />} />
            <Route path="bookings/:id" element={<AdminBookingDetailPage />} />
            <Route path="customers" element={<AdminCustomersPage />} />
            <Route path="quotations" element={<AdminQuotationsPage />} />
            <Route path="payments" element={<AdminPaymentsPage />} />
            <Route path="tickets" element={<AdminTicketsPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
            <Route path="admins" element={<AdminManagementPage />} />
            <Route path="reports" element={<AdminReportsPage />} />
            <Route path="activity-logs" element={<AdminActivityLogsPage />} />
          </Route>
        </Route>
      </Route>

      {/* Fallback */}
      <Route element={<PublicLayout />}>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

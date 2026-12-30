import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import LoadingState from '../components/common/LoadingState';
import PublicLayout from '../components/layout/PublicLayout';
import ProtectedRoute from './ProtectedRoute';
import RoleRoute from './RoleRoute';

import HomePage from '../pages/public/HomePage';
import AboutPage from '../pages/public/AboutPage';
const LiveTrainStatusPage = lazy(() => import('../pages/public/LiveTrainStatusPage'));
import ServicesPage from '../pages/public/ServicesPage';
import ContactPage from '../pages/public/ContactPage';
import PolicyPage from '../pages/public/PolicyPage';
import NotFoundPage from '../pages/public/NotFoundPage';

import LoginPage from '../pages/auth/LoginPage';
import RegisterPage from '../pages/auth/RegisterPage';
import VerifyEmailPage from '../pages/auth/VerifyEmailPage';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '../pages/auth/ResetPasswordPage';

const CustomerLayout = lazy(() => import('../components/layout/CustomerLayout'));
const AdminSidebarLayout = lazy(
  () => import('../components/layout/AdminSidebarLayout')
);

const CustomerDashboardPage = lazy(
  () => import('../pages/customer/CustomerDashboardPage')
);
const NewBookingPage = lazy(() => import('../pages/customer/NewBookingPage'));
const MyBookingsPage = lazy(() => import('../pages/customer/MyBookingsPage'));
const BookingDetailsPage = lazy(
  () => import('../pages/customer/BookingDetailsPage')
);
const MyTicketsPage = lazy(() => import('../pages/customer/MyTicketsPage'));
const NotificationsPage = lazy(
  () => import('../pages/customer/NotificationsPage')
);
const ProfilePage = lazy(() => import('../pages/customer/ProfilePage'));
const CustomerPaymentsPage = lazy(() => import('../pages/customer/CustomerPaymentsPage'));
const PaymentSuccessPage = lazy(() => import('../pages/customer/PaymentSuccessPage'));
const CustomerHistoryPage = lazy(() => import('../pages/customer/CustomerHistoryPage'));

const AdminDashboardPage = lazy(
  () => import('../pages/admin/AdminDashboardPage')
);
const AdminBookingsPage = lazy(
  () => import('../pages/admin/AdminBookingsPage')
);
const AdminBookingDetailPage = lazy(
  () => import('../pages/admin/AdminBookingDetailPage')
);
const AdminCustomersPage = lazy(
  () => import('../pages/admin/AdminCustomersPage')
);
const AdminQuotationsPage = lazy(
  () => import('../pages/admin/AdminQuotationsPage')
);
const AdminPaymentsPage = lazy(
  () => import('../pages/admin/AdminPaymentsPage')
);
const AdminTicketsPage = lazy(() => import('../pages/admin/AdminTicketsPage'));
const AdminSettingsPage = lazy(
  () => import('../pages/admin/AdminSettingsPage')
);
const AdminReportsPage = lazy(() => import('../pages/admin/AdminReportsPage'));
const AdminFeedbackPage = lazy(() => import('../pages/admin/AdminFeedbackPage'));
const AdminHistoryPage = lazy(() => import('../pages/admin/AdminHistoryPage'));

import RideFeatureGuard from '../components/ridemate/RideFeatureGuard';

const RideMateLandingPage = lazy(() => import('../pages/ridemate/RideMateLandingPage'));
const RideMateJoinPage = lazy(() => import('../pages/ridemate/RideMateJoinPage'));
const RideMateVerificationPage = lazy(() => import('../pages/ridemate/RideMateVerificationPage'));
const RideMateVehiclesPage = lazy(() => import('../pages/ridemate/RideMateVehiclesPage'));
const RideMateAddVehiclePage = lazy(() => import('../pages/ridemate/RideMateAddVehiclePage'));
const RideMateOfferPage = lazy(() => import('../pages/ridemate/RideMateOfferPage'));
const RideMateFindPage = lazy(() => import('../pages/ridemate/RideMateFindPage'));
const RideMateRequestPage = lazy(() => import('../pages/ridemate/RideMateRequestPage'));
const RideMateRideDetailsPage = lazy(() => import('../pages/ridemate/RideMateRideDetailsPage'));
const RideMateMyRidesPage = lazy(() => import('../pages/ridemate/RideMateMyRidesPage'));
const RideMateBookingPage = lazy(() => import('../pages/ridemate/RideMateBookingPage'));
const RideMateSafetyPage = lazy(() => import('../pages/ridemate/RideMateSafetyPage'));
const AdminRideMatePage = lazy(() => import('../pages/admin/AdminRideMatePage'));

export default function AppRoutes() {
  return (
    <Suspense fallback={<LoadingState label="Loading..." />}>
      <Routes>
        {/* Public & Auth Routes */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/live-train-status" element={<LiveTrainStatusPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/terms" element={<PolicyPage type="terms" />} />
          <Route path="/privacy" element={<PolicyPage type="privacy" />} />
          <Route
            path="/refund-and-cancellation"
            element={<PolicyPage type="refund" />}
          />
          <Route
            path="/refund-policy"
            element={<PolicyPage type="refund" />}
          />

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
              <Route path="bookings/:id/payment-success" element={<PaymentSuccessPage />} />
              <Route path="payments" element={<CustomerPaymentsPage />} />
              <Route path="tickets" element={<MyTicketsPage />} />
              <Route path="trains" element={<Navigate to="/customer/live-train-status" replace />} />
              <Route path="live-train-status" element={<LiveTrainStatusPage customerAccess />} />
              <Route path="history" element={<CustomerHistoryPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>
          </Route>

          {/* Admin Routes */}
          <Route element={<RoleRoute allowedRoles={['admin']} />}>
            <Route path="/admin" element={<AdminSidebarLayout />}>
              <Route index element={<AdminDashboardPage />} />
              <Route
                path="requests"
                element={<AdminBookingsPage requestsOnly />}
              />
              <Route path="bookings" element={<AdminBookingsPage />} />
              <Route path="bookings/:id" element={<AdminBookingDetailPage />} />
              <Route path="customers" element={<AdminCustomersPage />} />
              <Route path="quotations" element={<AdminQuotationsPage />} />
              <Route path="payments" element={<AdminPaymentsPage />} />
              <Route path="tickets" element={<AdminTicketsPage />} />
              <Route
                path="my-payment-details"
                element={<AdminPaymentsPage />}
              />
              <Route path="settings" element={<AdminSettingsPage />} />
              <Route path="reports" element={<AdminReportsPage />} />
              <Route path="history" element={<AdminHistoryPage />} />
              <Route path="feedback" element={<AdminFeedbackPage />} />
            </Route>
          </Route>
        </Route>

        {/* RideMate Routes (Feature-flagged) */}
        <Route path="/ridemate" element={<RideFeatureGuard landing><RideMateLandingPage /></RideFeatureGuard>} />
        <Route element={<ProtectedRoute />}>
          <Route element={<RoleRoute allowedRoles={['customer']} />}>
            <Route path="/customer/ridemate/join" element={<RideFeatureGuard><RideMateJoinPage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/verification" element={<RideFeatureGuard><RideMateVerificationPage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/vehicles" element={<RideFeatureGuard><RideMateVehiclesPage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/vehicles/new" element={<RideFeatureGuard><RideMateAddVehiclePage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/offer" element={<RideFeatureGuard rideOperation><RideMateOfferPage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/find" element={<RideFeatureGuard rideOperation><RideMateFindPage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/request" element={<RideFeatureGuard rideOperation><RideMateRequestPage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/rides" element={<RideFeatureGuard rideOperation><RideMateMyRidesPage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/bookings/:bookingId" element={<RideFeatureGuard rideOperation><RideMateBookingPage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/safety" element={<RideFeatureGuard><RideMateSafetyPage /></RideFeatureGuard>} />
            <Route path="/customer/ridemate/rides/:rideId" element={<RideFeatureGuard rideOperation><RideMateRideDetailsPage /></RideFeatureGuard>} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route element={<RoleRoute allowedRoles={['admin']} />}>
            <Route path="/admin/ridemate" element={<RideFeatureGuard><AdminRideMatePage /></RideFeatureGuard>} />
          </Route>
        </Route>

        {/* Fallback */}
        <Route element={<PublicLayout />}>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

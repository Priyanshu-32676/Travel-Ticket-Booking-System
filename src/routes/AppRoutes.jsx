import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import LoadingState from '../components/common/LoadingState';
import PublicLayout from '../components/layout/PublicLayout';
import ProtectedRoute from './ProtectedRoute';
import { AboutPage, BusPage, ContactPage, OffersPage, RideMateLandingPage, RideMateLayout, ServicesPage, preloadPage } from './publicPages';
import RoleRoute from './RoleRoute';

import HomePage from '../pages/public/HomePage';
const LiveTrainStatusPage = lazy(() => import('../pages/public/LiveTrainStatusPage'));
const VerifyReceiptPage = lazy(() => import('../pages/public/VerifyReceiptPage'));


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
const AccountPage = lazy(() => import('../pages/customer/AccountPage'));
const ProfilePage = lazy(() => import('../pages/customer/ProfilePage'));
const CustomerPaymentsPage = lazy(() => import('../pages/customer/CustomerPaymentsPage'));
const PaymentSuccessPage = lazy(() => import('../pages/customer/PaymentSuccessPage'));
const CustomerHistoryPage = lazy(() => import('../pages/customer/CustomerHistoryPage'));
const CustomerRefundsPage = lazy(() => import('../pages/customer/CustomerRefundsPage'));
const RefundManagement = lazy(() => import('../components/refunds/RefundManagement'));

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
const AdminOffersPage = lazy(() => import('../pages/admin/AdminOffersPage'));
const AdminCampaignsPage = lazy(() => import('../pages/admin/AdminCampaignsPage'));
const AdminWebsitePage = lazy(() => import('../pages/admin/AdminWebsitePage'));
const AdminSecurityPage = lazy(() => import('../pages/admin/AdminSecurityPage'));
const AdminReportsPage = lazy(() => import('../pages/admin/AdminReportsPage'));
const AdminFeedbackPage = lazy(() => import('../pages/admin/AdminFeedbackPage'));
const AdminHistoryPage = lazy(() => import('../pages/admin/AdminHistoryPage'));

import RideFeatureGuard from '../components/ridemate/RideFeatureGuard';

const DeleteAccountPage = lazy(() => import('../pages/public/DeleteAccountPage'));
const AdminAccountDeletionsPage = lazy(() => import('../pages/admin/AdminAccountDeletionsPage'));
const PolicyPage = lazy(() => import('../pages/public/PolicyPage'));
const NotFoundPage = lazy(() => import('../pages/public/NotFoundPage'));
const LoginPage = lazy(() => import('../pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('../pages/auth/RegisterPage'));
const VerifyEmailPage = lazy(() => import('../pages/auth/VerifyEmailPage'));
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('../pages/auth/ResetPasswordPage'));
const RideMatePoliciesPage = lazy(() => import('../pages/ridemate/RideMatePoliciesPage'));
const RideMateHomePage = lazy(() => import('../pages/ridemate/RideMateHomePage'));
const RideMateJoinPage = lazy(() => import('../pages/ridemate/RideMateJoinPage'));
const RideMateVerificationPage = lazy(() => import('../pages/ridemate/RideMateVerificationPage'));
const RideMateVehiclesPage = lazy(() => import('../pages/ridemate/RideMateVehiclesPage'));
const RideMateAddVehiclePage = lazy(() => import('../pages/ridemate/RideMateAddVehiclePage'));
const RideMateDriverPage = lazy(() => import('../pages/ridemate/RideMateDriverPage'));
const RideMateAccountPage = lazy(() => import('../pages/ridemate/RideMateAccountPage'));
const RideMateNotificationsPage = lazy(() => import('../pages/ridemate/RideMateNotificationsPage'));
const RideMatePaymentsPage = lazy(() => import('../pages/ridemate/RideMatePaymentsPage'));
const RideMateSafetyPage = lazy(() => import('../pages/ridemate/RideMateSafetyPage'));
const RideMateOfferPage = lazy(() => import('../pages/ridemate/RideMateOfferPage'));
const RideMateFindPage = lazy(() => import('../pages/ridemate/RideMateFindPage'));
const RideMateRequestPage = lazy(() => import('../pages/ridemate/RideMateRequestPage'));
const RideMateMyRidesPage = lazy(() => import('../pages/ridemate/RideMateMyRidesPage'));
const RideMateMessagesPage = lazy(() => import('../pages/ridemate/RideMateMessagesPage'));
const RideMateTripPage = lazy(() => import('../pages/ridemate/RideMateTripPage'));
const RideMateBookingPage = lazy(() => import('../pages/ridemate/RideMateBookingPage'));
const SharedTripPage = lazy(() => import('../pages/public/SharedTripPage'));
const RideMateRideDetailsPage = lazy(() => import('../pages/ridemate/RideMateRideDetailsPage'));

const AdminRideMatePage = lazy(() => import('../pages/admin/AdminRideMatePage'));

// On the public page of RideMate the frame and its content are fetched together, not one after the other.
if (window.location.pathname === '/ridemate') preloadPage('/ridemate').catch(() => {});

export default function AppRoutes() {
  return (
    <Suspense fallback={<LoadingState label="Loading..." />}>
      <Routes>
        {/* Public & Auth Routes */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/bus" element={<BusPage />} />
          <Route path="/offers" element={<OffersPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/live-train-status" element={<LiveTrainStatusPage />} />
          <Route path="/verify-receipt" element={<VerifyReceiptPage />} />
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

          <Route path="/delete-account" element={<DeleteAccountPage />} />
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
              <Route path="refunds" element={<CustomerRefundsPage />} />
              <Route path="offers" element={<OffersPage inside />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<AccountPage />} />
              <Route path="profile/edit" element={<ProfilePage />} />
              <Route path="ridemate" element={<RideFeatureGuard><RideMateLayout /></RideFeatureGuard>}>
                <Route index element={<RideMateHomePage />} />
                <Route path="join" element={<RideMateJoinPage />} />
                <Route path="verification" element={<RideMateVerificationPage />} />
                <Route path="vehicles" element={<RideMateVehiclesPage />} />
                <Route path="vehicles/new" element={<RideMateAddVehiclePage />} />
                <Route path="drive" element={<RideMateDriverPage />} />
                <Route path="account" element={<RideMateAccountPage />} />
                <Route path="notifications" element={<RideMateNotificationsPage />} />
                <Route path="payments" element={<RideMatePaymentsPage />} />
                <Route path="safety" element={<RideMateSafetyPage />} />
                <Route path="offer" element={<RideFeatureGuard rideOperation><RideMateOfferPage /></RideFeatureGuard>} />
                <Route path="find" element={<RideFeatureGuard rideOperation><RideMateFindPage /></RideFeatureGuard>} />
                <Route path="request" element={<RideFeatureGuard rideOperation><RideMateRequestPage /></RideFeatureGuard>} />
                <Route path="rides" element={<RideFeatureGuard rideOperation><RideMateMyRidesPage /></RideFeatureGuard>} />
                <Route path="messages" element={<RideFeatureGuard rideOperation><RideMateMessagesPage /></RideFeatureGuard>} />
                <Route path="bookings/:bookingId" element={<RideFeatureGuard rideOperation><RideMateBookingPage /></RideFeatureGuard>} />
                <Route path="trip/:bookingId" element={<RideFeatureGuard rideOperation><RideMateTripPage /></RideFeatureGuard>} />
                <Route path="rides/:rideId" element={<RideFeatureGuard rideOperation><RideMateRideDetailsPage /></RideFeatureGuard>} />
              </Route>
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
              <Route path="refunds" element={<RefundManagement admin />} />
              <Route path="tickets" element={<AdminTicketsPage />} />
              <Route
                path="my-payment-details"
                element={<AdminPaymentsPage />}
              />
              <Route path="settings" element={<AdminSettingsPage />} />
              <Route path="coupons" element={<AdminOffersPage />} />
              <Route path="campaigns" element={<AdminCampaignsPage />} />
              <Route path="website" element={<AdminWebsitePage />} />
              <Route path="security" element={<AdminSecurityPage />} />
              <Route path="reports" element={<AdminReportsPage />} />
              <Route path="history" element={<AdminHistoryPage />} />
              <Route path="feedback" element={<AdminFeedbackPage />} />
              <Route path="account-deletions" element={<AdminAccountDeletionsPage />} />
            </Route>
          </Route>
        </Route>

        {/* RideMate Routes (Feature-flagged) */}
        <Route element={<RideFeatureGuard landing><RideMateLayout landing /></RideFeatureGuard>}>
          <Route path="/ridemate" element={<RideMateLandingPage />} />
          <Route path="/ridemate/policies" element={<RideMatePoliciesPage />} />
          <Route path="/ridemate/policies/:slug" element={<RideMatePoliciesPage />} />
        </Route>
        <Route path="/trip" element={<RideFeatureGuard landing><SharedTripPage /></RideFeatureGuard>} />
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

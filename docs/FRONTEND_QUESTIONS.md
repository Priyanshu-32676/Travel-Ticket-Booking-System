# Frontend Questions & Backend Contract Requirements for Member 1

Please provide `docs/DATABASE_SCHEMA.md`, `docs/BACKEND_CONTRACT.md`, and `docs/SECURITY_RULES.md` covering the items below so the frontend can integrate directly without guessing any table, column, RPC, status, or bucket names.

## 1. Authentication, Phone Uniqueness & Roles
1. **Email + Mobile Number Login**: Login supports email or mobile number (`+91` default, saved in international E.164 format) + password via Supabase Auth, without looking up a user's email from their mobile number in the frontend.
   - How is `auth.users.phone` populated and kept in sync during registration when email verification is required?
   - How is mobile number uniqueness enforced (database constraint, Auth hook, or RPC), and what error code/message should the frontend map?
2. **Role Resolution**: Which exact table, view, or RPC provides the authenticated user's role?
3. **Admin Invitations**: What is the exact RPC/flow for inviting an admin and accepting an admin invitation (no public admin registration)?

## 2. Agency Settings & Policy Text (Required Before Registration Goes Live)
1. **Business Details**: Exact column names for agency name, phone, email, address, logo, payment QR code, UPI ID, currency, and payment instructions.
2. **Approved Policy Text**: Exact columns for owner-approved **Terms**, **Privacy**, and **Refund & Cancellation** text.
   - Note: Approved **Terms** and **Privacy** text are required before customer registration goes live.
3. **Public Read Access**: Confirm unauthenticated visitors have `SELECT` access to public agency settings (for Home, About, Contact, and Policy pages) without exposing sensitive fields.

## 3. Tatkal Rules & Configurable Settings
1. **Separate Windows**: Confirm the agency settings columns for:
   - **Customer request cut-off** (separate from the agent booking window).
   - **Agent booking window** (from 10:30 AM IST for AC classes, 11:30 AM IST for non-AC classes).
   - **Max passengers per Tatkal request** (default 4).
2. **Originating Station Date vs Boarding Date**: Tatkal opens one day before the train leaves its originating station, which may differ from the customer's boarding date. Confirm whether any optional originating-date or train-schedule fields exist, and confirm that the backend does not reject requests based on boarding date alone (admin confirms eligibility).

## 4. Tables, Columns, Statuses & RPCs
1. **Bookings & Passengers**:
   - Exact table/column names and status enums for bookings and passengers.
   - Train-specific columns: `Normal`/`Tatkal`, train number/name, class, boarding station, berth preference.
   - How the booking reference is generated (DB trigger/default/RPC) and how duplicate submissions are prevented server-side.
   - Customer cancellation rules and RPC/status transitions.
2. **Quotations**:
   - Exact columns for base price, service charge, total, currency, notes, validity timestamp, status, and customer response.
   - Exact RPC or update rules for accepting/rejecting quotations and blocking expired quotations.
3. **Payments**:
   - Exact columns for payable amount, UTR number, receipt file path, verification status, rejection reason, and verification history.
4. **Tickets (`MyTicketsPage` & Admin Tickets)**:
   - Exact columns for booking reference, ticket number, travel details, upload date, and file path for signed-URL downloads.
   - Exact flow/RPC for admin uploading a ticket, entering the ticket number, and confirming the booking.
5. **Notifications & Activity Logs**:
   - Exact schema for notifications (unread state, booking link, mark-as-read) and whether Supabase Realtime is enabled on the notifications table.
   - Exact schema/views/RPCs for admin reports and activity logs.

## 5. Storage Buckets & Signed URLs
1. **Buckets & Paths**: Exact bucket names and object path conventions for:
   - Customer payment receipts (JPG, JPEG, PNG, WEBP, PDF up to 10 MB).
   - Agency-uploaded tickets (downloaded via signed URLs only).
   - Agency logo and payment QR code.
2. **RLS & Signed URL Expiry**: Storage RLS policies and expected signed URL TTL.

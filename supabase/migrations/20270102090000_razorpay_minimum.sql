-- Enforce the checkout minimum for new orders without blocking deployment on historical rows.
ALTER TABLE public.razorpay_orders
  ADD CONSTRAINT razorpay_orders_minimum_paise CHECK (amount_paise >= 100) NOT VALID;

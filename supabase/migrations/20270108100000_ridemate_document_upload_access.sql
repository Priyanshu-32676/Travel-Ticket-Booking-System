-- The upload_ridemate_document function could not read the reviewer list or save the document row, so every upload
-- ended with "Document review is paused". It gets only the columns it uses: it cannot approve, change or delete anything.
GRANT SELECT (user_id, is_active, revoked_at) ON public.ride_reviewers TO service_role;
GRANT INSERT (owner_id, vehicle_id, doc_category, file_path, file_name, mime_type, file_size, expires_at), SELECT (id, status) ON public.ride_documents TO service_role;

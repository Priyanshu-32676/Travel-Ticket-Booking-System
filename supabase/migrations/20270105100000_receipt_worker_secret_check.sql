-- Lets the receipt worker check its caller against the Vault secret that the
-- scheduled job already sends, so the value needs no second copy in Edge secrets.
-- The function only answers true or false and never returns the secret.
CREATE FUNCTION public.check_receipt_worker_secret(p_secret text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE expected text;
BEGIN
  SELECT decrypted_secret INTO expected FROM vault.decrypted_secrets WHERE name = 'receipt_worker_secret';
  IF p_secret IS NULL OR expected IS NULL OR length(expected) < 32 THEN RETURN false; END IF;
  -- Comparing digests keeps timing independent of how much of the value matches.
  RETURN sha256(convert_to(p_secret, 'UTF8')) = sha256(convert_to(expected, 'UTF8'));
END;
$$;
REVOKE ALL ON FUNCTION public.check_receipt_worker_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_receipt_worker_secret(text) TO service_role;

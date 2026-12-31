const FRIENDLY_ERROR_MAP = {
  invalid_credentials: 'The email/mobile number or password you entered is incorrect.',
  email_not_confirmed: 'Please verify your email address before signing in.',
  user_already_exists: 'An account with this email or mobile number already exists.',
  over_request_rate_limit: 'Too many attempts. Please wait a moment and try again.',
  session_expired: 'Your session has expired. Please sign in again.',
  network_error: 'Unable to connect right now. Check your internet connection and try again.',
  unauthorized: 'You do not have permission to access this page.',
  AUTH_REQUIRED: 'Please log in to continue.',
  FORBIDDEN_ROLE: 'You do not have permission to perform this action.',
  NOT_FOUND: 'The requested record could not be found.',
  INVALID_STATUS_TRANSITION: 'This action is not allowed in the current booking status.',
  QUOTATION_EXPIRED: 'This quotation has expired and can no longer be accepted.',
  DUPLICATE_UTR: 'This UTR number has already been submitted.',
  VALIDATION_ERROR: 'Please check your input and try again.',
  CONFIRM_IDENTITY: 'Nothing was changed, because it was not confirmed that it is you.',
  SECOND_STEP_REQUIRED: 'Enter the code of your authenticator app first. Reload this page.',
  COMING_SOON: 'Bus booking has not started yet. Train and flight requests are open.',
  PAYMENT_STARTED: 'The customer has already opened the payment page, so the price is fixed. Give more time at the same price, or ask the customer to send a new request.',
  HUMAN_CHECK_FAILED: 'We could not check that you are a person. Reload the page and try again. A content blocker can stop this check.',
  TOO_MANY_REQUESTS: 'You have sent many requests today. Please try again tomorrow, or contact us.',
};

const CONTRACT_ERROR_CODES = [
  'AUTH_REQUIRED',
  'FORBIDDEN_ROLE',
  'NOT_FOUND',
  'INVALID_STATUS_TRANSITION',
  'QUOTATION_EXPIRED',
  'DUPLICATE_UTR',
  'VALIDATION_ERROR',
  'TOO_MANY_REQUESTS',
  'HUMAN_CHECK_FAILED',
  'COMING_SOON',
  'PAYMENT_STARTED',
  'CONFIRM_IDENTITY',
  'SECOND_STEP_REQUIRED',
];

export function toFriendlyError(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;

  const code = error.code || error.error_code || '';
  if (code && FRIENDLY_ERROR_MAP[code]) {
    return FRIENDLY_ERROR_MAP[code];
  }

  const rawMessage = error.message || '';
  for (const contractCode of CONTRACT_ERROR_CODES) {
    if (rawMessage.includes(contractCode)) {
      return FRIENDLY_ERROR_MAP[contractCode];
    }
  }

  const message = rawMessage.toLowerCase();
  if (message.includes('invalid login credentials')) {
    return FRIENDLY_ERROR_MAP.invalid_credentials;
  }
  if (message.includes('captcha')) {
    return FRIENDLY_ERROR_MAP.HUMAN_CHECK_FAILED;
  }
  if (message.includes('email not confirmed')) {
    return FRIENDLY_ERROR_MAP.email_not_confirmed;
  }
  if (message.includes('already registered') || message.includes('duplicate')) {
    return FRIENDLY_ERROR_MAP.user_already_exists;
  }
  if (message.includes('failed to fetch') || message.includes('network')) {
    return FRIENDLY_ERROR_MAP.network_error;
  }
  if (message.includes('jwt') || message.includes('expired')) {
    return FRIENDLY_ERROR_MAP.session_expired;
  }

  return fallback;
}

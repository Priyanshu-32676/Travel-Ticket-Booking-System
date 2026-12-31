// Is this call from our own schedule? The secret lives in the vault and in the function settings, nowhere else.
export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

export function isAuthorizedSchedulerRequest(req: Request, schedulerSecret: string): boolean {
  if (!schedulerSecret) return false;
  const headerSecret = req.headers.get('x-scheduler-secret') ?? '';
  if (!headerSecret) return false;
  return timingSafeEqual(headerSecret, schedulerSecret);
}

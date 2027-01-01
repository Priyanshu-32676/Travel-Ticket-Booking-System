// The name in e-mails and receipts. It has to be the one in brand.json (src/test/brand.test.js compares them).
export const BRAND = 'Yaarido';
export const COMPANY = 'Yaarido';
export const FORMERLY = 'YatraSetu Travels';
export const TAGLINE = 'Har Safar, Yaari Ke Saath.';
export const DOMAIN = 'yaarido.in';
export const SUPPORT_EMAIL = 'yaaridotravel@gmail.com';
// A receipt keeps the name that stands in its file. Receipts signed before this moment were issued under the former name.
export const RENAMED_AT = '2027-01-01T00:00:00+05:30';
export const issuerOn = (signedAt: string) => new Date(signedAt) < new Date(RENAMED_AT) ? `${FORMERLY} (now ${COMPANY})` : COMPANY;

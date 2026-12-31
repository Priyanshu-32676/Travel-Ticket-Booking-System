import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { PDFDocument, PDFName, PDFDict } from 'pdf-lib';
import { receiptModule } from './helpers/receiptModules.mjs';

const cryptoTools = await receiptModule('supabase/functions/_shared/receiptCrypto.ts');
const {renderSignedReceipt,verificationUrl} = await receiptModule('supabase/functions/_shared/signedReceiptPdf.ts');
function keys() {
  const pair = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  return {privateKey:pair.privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),
    publicKey:pair.publicKey.export({type:'spki',format:'der'}).toString('base64')};
}
// The development signing key exists only in this process.
const current = keys(), historical = keys();
const signer = await cryptoTools.loadSigner(current.privateKey,current.publicKey,'yst-test-key');
await assert.rejects(() => cryptoTools.loadSigner(current.privateKey,historical.publicKey,'yst-test-key'));
const token = 'a'.repeat(64), signedAt = '2027-01-05T10:30:00.000Z';
const snapshot = {customerName:'Sample आशु Kumar',bookingReference:'TEST-BOOKING-001',travelType:'Train',
  source:'Vijayawada',destination:'New Delhi',journeyDate:'2027-02-01',paymentId:'pay_TESTONLY',
  paidAt:signedAt,method:'upi',amount:110,currency:'INR'};
const meta = {receiptNumber:'YST-RCP-20270105-000001',token,signedAt,keyId:signer.id,sample:true};
const pdf = await renderSignedReceipt('payment',snapshot,meta);
await renderSignedReceipt('payment',{...snapshot,customerName:'Sample\u202fName'},meta);
const parsed = await PDFDocument.load(pdf);
assert.equal(parsed.getPageCount(),1);
const annotations = parsed.getPage(0).node.lookup(PDFName.of('Annots'));
const link = parsed.context.lookup(annotations.get(0),PDFDict).lookup(PDFName.of('A'),PDFDict);
assert.equal(link.lookup(PDFName.of('URI')).decodeText(),verificationUrl(token));
assert.equal(await cryptoTools.sha256(pdf),await cryptoTools.sha256(await renderSignedReceipt('payment',snapshot,meta)));
const hash = await cryptoTools.sha256(pdf);
const record = {id:'00000000-0000-4000-8000-000000000001',receipt_number:meta.receiptNumber,document_type:'payment',
  verification_token:token,verified_reference:'pay_TESTONLY',amount_paise:11000,currency:'INR',signed_at:signedAt,
  key_id:signer.id,pdf_hash:hash};
const signature = await signer.sign(record);
assert.equal(await cryptoTools.verifyRecord(record,signature,current.publicKey),true);
assert.equal(await cryptoTools.verifyRecord(record,signature,historical.publicKey),false);
assert.equal(await cryptoTools.verifyRecord({...record,amount_paise:11001},signature,current.publicKey),false);
assert.equal(await cryptoTools.verifyRecord(record,'AAAA',current.publicKey),false);
const changed = new Uint8Array(pdf.length+1); changed.set(pdf); changed[pdf.length]=32;
assert.notEqual(await cryptoTools.sha256(changed),hash);
const long = await renderSignedReceipt('payment',{...snapshot,customerName:'Long customer name '.repeat(20),
  source:'Long station name '.repeat(12),destination:'Destination station '.repeat(12)},meta);
assert.ok((await PDFDocument.load(long)).getPageCount() > 1);
await assert.rejects(() => renderSignedReceipt('payment',{...snapshot,customerName:'Unsupported 🧭'},meta),
  /UNSUPPORTED_RECEIPT_CHARACTER/);
const refund = await renderSignedReceipt('refund',{originalReceipt:meta.receiptNumber,bookingReference:'TEST-BOOKING-001',
  originalAmount:110,amount:50,currency:'INR',refundReference:'TEST-REFUND',processedAt:signedAt,refundMethod:'external'},
  {...meta,receiptNumber:'YST-RFD-20270105-000001',token:'b'.repeat(64)});
assert.equal((await PDFDocument.load(refund)).getPageCount(),1);
const refundRecord = {...record,id:'00000000-0000-4000-8000-000000000002',document_type:'refund',
  receipt_number:'YST-RFD-20270105-000001',verification_token:'b'.repeat(64),verified_reference:'TEST-REFUND',
  amount_paise:5000,pdf_hash:await cryptoTools.sha256(refund)};
const refundSignature = await signer.sign(refundRecord);
assert.equal(await cryptoTools.verifyRecord(refundRecord,refundSignature,current.publicKey),true);
assert.match(verificationUrl(token),/\/verify-receipt\?token=/);
if (process.argv.includes('--samples')) {
  await mkdir('output/pdf',{recursive:true});
  await writeFile('output/pdf/YatraSetu-Sample-Payment-Receipt.pdf',pdf);
  await writeFile('output/pdf/YatraSetu-Sample-Refund-Acknowledgement.pdf',refund);
  await writeFile('output/pdf/sample-signature-manifest.json',JSON.stringify({test_data:true,
    note:'Offline test signatures only. These tokens are not registered on the production site.',
    public_spki:current.publicKey,documents:[{record,signature},{record:refundRecord,signature:refundSignature}]},null,2));
}
console.log('Signed receipt PDF, deterministic hash, ECDSA, tampering, key rotation and refund tests passed.');

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { receiptModule } from './helpers/receiptModules.mjs';

const tools = await receiptModule('supabase/functions/_shared/receiptCrypto.ts');
const manifest = JSON.parse(await readFile('output/pdf/sample-signature-manifest.json','utf8'));
assert.equal(manifest.test_data,true);
for (const item of manifest.documents) {
  const filename = item.record.document_type === 'refund' ?
    'YatraSetu-Sample-Refund-Acknowledgement.pdf' : 'YatraSetu-Sample-Payment-Receipt.pdf';
  const pdf = new Uint8Array(await readFile('output/pdf/' + filename));
  assert.equal(await tools.sha256(pdf),item.record.pdf_hash);
  assert.equal(await tools.verifyRecord(item.record,item.signature,manifest.public_spki),true);
}
console.log('Offline sample PDF hashes and detached signatures verified.');

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

const dir = await mkdtemp(path.join(tmpdir(),'yst-qr-test-'));
try {
  for (const [name,token] of [['Payment-Receipt','a'],['Refund-Acknowledgement','b']]) {
    const prefix = path.join(dir,token), png = prefix + '.png';
    execFileSync('pdftoppm',['-f','1','-l','1','-scale-to','1200','-png','-singlefile',
      'output/pdf/YatraSetu-Sample-' + name + '.pdf',prefix]);
    const image = PNG.sync.read(await readFile(png));
    const result = jsQR(new Uint8ClampedArray(image.data),image.width,image.height);
    assert.equal(result?.data,'https://yatrasetu-travels.netlify.app/verify-receipt?token=' + token.repeat(64));
    await unlink(png);
  }
  console.log('Both rendered sample QR codes decoded successfully.');
} finally {
  for (const name of ['a.png','b.png']) {
    try { await unlink(path.join(dir,name)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  await rmdir(dir);
}

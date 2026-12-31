import { generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';
import { mkdir, realpath, writeFile, access, rmdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
if (outIndex >= 0 && !args[outIndex+1]) throw new Error('Provide a new output directory after --out.');
const requested = path.resolve(outIndex >= 0 ? args[outIndex+1] : path.join(tmpdir(),'yatrasetu-receipt-dev-' + randomBytes(8).toString('hex')));
const parent = await realpath(path.dirname(requested));
const out = path.join(parent,path.basename(requested));
if (/onedrive/i.test(out)) throw new Error('Choose a directory outside OneDrive.');
if (process.platform === 'win32' && /\\Users\\Public(?:\\|$)/i.test(out)) throw new Error('Choose a private user directory.');
let ancestor = parent;
while (true) {
  try { await access(path.join(ancestor,'.git')); throw new Error('Choose a directory outside Git repositories.'); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  const next = path.dirname(ancestor); if (next === ancestor) break; ancestor = next;
}
const pair = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const probe = Buffer.from('YatraSetu signing key self-test');
if (!verify('sha256',probe,pair.publicKey,sign('sha256',probe,pair.privateKey))) throw new Error('Key self-test failed.');
const id = 'yst-' + randomBytes(12).toString('hex');
const privateKey = pair.privateKey.export({format:'der',type:'pkcs8'}).toString('base64');
const publicKey = pair.publicKey.export({format:'der',type:'spki'}).toString('base64');
await mkdir(out,{mode:0o700}); // Exclusive directory creation prevents overwriting any existing key.
if (process.platform === 'win32') {
  // Windows ignores POSIX mode bits. Refuse to write the private key if the new
  // directory grants access to identities outside the user, SYSTEM or administrators.
  const checkAcl = `
    $ErrorActionPreference = 'Stop'
    $allowed = @([System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value, 'S-1-5-18', 'S-1-5-32-544')
    $rules = (Get-Acl -LiteralPath $env:YST_KEY_DIRECTORY).Access
    foreach ($rule in $rules) {
      if ($rule.AccessControlType -eq 'Allow') {
        $sid = $rule.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value
        if ($sid -notin $allowed) { exit 1 }
      }
    }
    exit 0
  `;
  try {
    execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',checkAcl],
      {env:{...process.env,YST_KEY_DIRECTORY:out},stdio:'pipe'});
  } catch {
    await rmdir(out);
    throw new Error('Directory permissions are too broad. Choose a private directory with restricted NTFS permissions.');
  }
}
await writeFile(path.join(out,'receipt-signing.env'),
  'RECEIPT_SIGNING_PRIVATE_KEY=' + privateKey + '\nRECEIPT_SIGNING_PUBLIC_KEY=' + publicKey +
  '\nRECEIPT_SIGNING_KEY_ID=' + id + '\n',{mode:0o600,flag:'wx'});
console.log('Signing key self-test passed. Key ID: ' + id);
console.log('Secret file created in: ' + out);

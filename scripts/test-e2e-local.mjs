import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const port = 5175;
const env = {...process.env,PLAYWRIGHT_BASE_URL:'http://127.0.0.1:' + port,
  VITE_SUPABASE_URL:'http://127.0.0.1:54321',VITE_SUPABASE_ANON_KEY:'local-test-placeholder',
  VITE_RIDEMATE_ENABLED:'true',VITE_RIDEMATE_PUBLIC_ONLY:'false',VITE_RIDEMATE_ENROLLMENT_ONLY:'false'};
const server = spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],
  {env,stdio:'inherit'});
try {
  let ready = false;
  for (let i=0;i<60;i++) {
    if (server.exitCode !== null) throw new Error('Local Vite server exited.');
    try { const response = await fetch(env.PLAYWRIGHT_BASE_URL); if (response.ok) { ready=true; break; } } catch { /* Starting. */ }
    await delay(500);
  }
  if (!ready) throw new Error('Local Vite server did not become reachable.');
  const runner = spawn(process.execPath,['node_modules/@playwright/test/cli.js','test','--workers=1',...process.argv.slice(2)],
    {env,stdio:'inherit'});
  const exitCode = await new Promise((resolve,reject) => { runner.on('error',reject); runner.on('exit',resolve); });
  process.exitCode = exitCode ?? 1;
} finally { server.kill(); }

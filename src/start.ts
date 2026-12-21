import { hosted } from './lib/storage'

// Resolve the account before importing modules which read the notebook at startup.
async function start() {
  if (hosted) await (await import('./lib/account')).bootstrap()
  await import('./main')
}
void start()

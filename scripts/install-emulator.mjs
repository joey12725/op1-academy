import { installEmulator } from '../server/emulator.mjs'
console.log('Verifying optional op1emu browser modules…')
const result = await installEmulator()
console.log('Ready for a local engine self-test · ' + result.release)

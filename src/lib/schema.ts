import { z } from 'zod'

// The browser uses a strict script-src. Skip even the optional Function()
// capability probe, which some browsers report as a policy violation.
z.config({ jitless: true })
export { z }

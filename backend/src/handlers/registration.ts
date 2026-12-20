import type { PreSignUpTriggerEvent } from 'aws-lambda'
import { createPolicy } from '../admin/policy.ts'

const table = process.env.ADMIN_TABLE
if (!table) throw new Error('Missing ADMIN_TABLE')
const policy = createPolicy(table)
export const handler = async (event: PreSignUpTriggerEvent) => {
  if (event.triggerSource === 'PreSignUp_SignUp' && !(await policy.settings()).registrationOpen) {
    throw new Error('New reader registration is paused.')
  }
  return event
}

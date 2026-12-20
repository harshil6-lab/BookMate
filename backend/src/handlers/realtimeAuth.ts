import { createConnections } from '../realtime/connections.ts'
import { createConnectAuthorizer } from '../realtime/socket.ts'
import { createRealtimeStore } from '../realtime/store.ts'

const table = process.env.REALTIME_TABLE
if (!table) throw new Error('Missing REALTIME_TABLE')
export const handler = createConnectAuthorizer(createConnections(createRealtimeStore(table), async () => {}))

import { getConfig } from './config.js'
import { buildApp } from './app.js'
import { startContractWorker } from './services/electronic-contract-worker.js'

const config = getConfig()
const app = await buildApp(config)
startContractWorker(app)

try {
  await app.listen({ host: '0.0.0.0', port: config.port })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}

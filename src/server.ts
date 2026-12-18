import { env } from "./config/env.js" // env validation using zod
import { logger } from "./config/logger.js" // logger pino wrapper
import { createApp } from "./http/app.js" // create the actual connection with pino

const app = createApp(logger)

export const server = app.listen(env.PORT, ()=>{
    logger.info({port: env.PORT, env: env.NODE_ENV}, "HTTP server listening")
})

// export {server}

// Preloaded by scripts/test-postgres.mjs: sends the Neon driver's queries to the local test server.
import { neonConfig } from "@neondatabase/serverless";
if (process.env.LOCAL_NEON) neonConfig.fetchEndpoint = () => `${process.env.LOCAL_NEON}/sql`;

# AF-EtMart Backend Progress

## Current milestone
Milestone 1: Backend foundation (in progress)

## Completed
- Git ignore rules for dependencies and environment files
- Environment validation (`server/src/config/env.js`)
- PostgreSQL connection pool (`server/src/db/pool.js`)
- Local development and test databases

## Pending (Milestone 1)
- Express app and server startup
- Health-check endpoint
- Centralized error handling
- Request validation
- Graceful shutdown
- Basic tests

## Decisions
- Node.js with ES modules, Express, pg, Zod
- Environment files loaded with Node's `--env-file`
- Application database role is not a superuser

## Actual test results (manual, 2026-11-30)
- Valid environment loads: passed
- Invalid PORT and DATABASE_URL rejected: passed
- Database connection as `af_etmart_app`, superuser false: passed
- `.env` ignored by Git: passed
- Automated tests: none yet

## Next task
Express app with health check and error handling

# AF-EtMart Backend Progress

## Current milestone
Milestone 1: Backend foundation (in progress)

## Completed
- Git ignore rules for dependencies and environment files
- Environment validation
- PostgreSQL connection pool
- Local development and test databases
- Centralized error handling
- Express app with request IDs and health check

## Pending (Milestone 1)
- Server startup and graceful shutdown
- Request validation
- Security headers (helmet awaiting approval)
- Basic tests

## Decisions
- Node.js with ES modules, Express, pg, Zod
- Environment files loaded with Node's `--env-file`
- Application database role is not a superuser
- Commit and push after every milestone

## Actual test results (manual, 2026-11-30)
- Valid environment loads; invalid values rejected: passed
- Database connection as non-superuser: passed
- Error responses 404, 500, 409, 400, 413: passed
- Health check 200, simulated outage 503, unknown route 404: passed
- Automated tests: none yet

## Next task
Server startup and graceful shutdown

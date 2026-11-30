-- DEV ONLY: wipe all app schemas. `pnpm db:reset` then migrates, sets up roles and seeds.
drop schema if exists lms cascade;
drop schema if exists sms cascade;
drop schema if exists core cascade;
drop schema if exists drizzle cascade;

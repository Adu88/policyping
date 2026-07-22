import { config } from 'dotenv';

config({ path: '.env.test' });

// In tests the app DB and the test DB are the same database: helpers seed via
// TEST_DATABASE_URL, route handlers read via getDb()/DATABASE_URL. Locally
// .env.test sets both; CI supplies only TEST_DATABASE_URL, so mirror it onto
// DATABASE_URL when the latter is absent. Guarded to avoid assigning the string
// "undefined" and to never override an explicit .env.test value.
if (!process.env.DATABASE_URL && process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}

// Hard rule from the contract: tests must never run as production.
process.env.APP_ENV = 'test';

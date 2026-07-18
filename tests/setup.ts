import { config } from 'dotenv';

config({ path: '.env.test' });
// Hard rule from the contract: tests must never run as production.
process.env.APP_ENV = 'test';

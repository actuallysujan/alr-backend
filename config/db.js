const { Pool } = require('pg');
require('dotenv').config();

const isDatabaseUrl = Boolean(process.env.DATABASE_URL);
const isLocalDbUrl =
  isDatabaseUrl &&
  (process.env.DATABASE_URL.includes('localhost') ||
    process.env.DATABASE_URL.includes('127.0.0.1'));

const poolConfig = isDatabaseUrl
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: isLocalDbUrl ? false : { rejectUnauthorized: false },
    }
  : {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT) || 5432,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      ssl:
        process.env.DB_SSL === 'true'
          ? { rejectUnauthorized: false }
          : false,
    };

const pool = new Pool(poolConfig);

const initDb = async () => {
  if (!isDatabaseUrl && !process.env.DB_HOST) {
    console.error(
      'ERROR: No database configuration found! On Render, add DATABASE_URL in the Environment tab.'
    );
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ads (
      id SERIAL PRIMARY KEY,
      title VARCHAR(255),
      image_name VARCHAR(255) NOT NULL,
      image_path VARCHAR(500) NOT NULL,
      mime_type VARCHAR(100),
      image_data BYTEA,
      redirect_url VARCHAR(500),
      is_active BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Ensure columns exist if table was created earlier
  await pool.query('ALTER TABLE ads ADD COLUMN IF NOT EXISTS mime_type VARCHAR(100);');
  await pool.query('ALTER TABLE ads ADD COLUMN IF NOT EXISTS image_data BYTEA;');

  console.log('PostgreSQL connected & "ads" table verified.');
};

module.exports = { pool, initDb };

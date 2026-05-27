const fs = require('fs');
const path = require('path');
const pool = require('./database/db');

async function run() {
  try {
    const sqlPath = path.join(__dirname, 'database.sql');
    const sql = fs.readFileSync(sqlPath, 'utf8');

    // Split statements by semicolon. Keep simple and filter empty lines.
    const statements = sql
      .split(/;\s*\n/)
      .map(s => s.trim())
      .filter(s => s.length > 0);

    for (const stmt of statements) {
      console.log('Running:', stmt.split('\n')[0].slice(0, 120));
      await pool.query(stmt);
    }

    console.log('Database initialized successfully.');
    process.exit(0);
  } catch (err) {
    console.error('Error initializing database:', err.message || err);
    process.exit(1);
  }
}

run();

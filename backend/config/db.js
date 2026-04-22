// config/db.js
// This file sets up the SQLite database connection
// We use SQLite instead of MySQL to instantly fix the password login issues

const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const path = require('path');
const bcrypt = require('bcryptjs');

let dbPromise;

async function initDb() {
  dbPromise = await open({
    filename: path.join(__dirname, '../../database/ai_chat.db'),
    driver: sqlite3.Database
  });

  await dbPromise.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      username   VARCHAR(30)  NOT NULL UNIQUE,
      email      VARCHAR(100) NOT NULL UNIQUE,
      password   VARCHAR(255) NOT NULL,
      created_at TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS messages (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER      NOT NULL,
      content    TEXT         NOT NULL,
      created_at TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP    DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Insert AI User if not exists
  const aiExists = await dbPromise.get("SELECT id FROM users WHERE username = 'NeuralChat AI'");
  if (!aiExists) {
    await dbPromise.run(
      "INSERT INTO users (username, email, password) VALUES ('NeuralChat AI', 'ai@neuralchat.com', 'no-password')"
    );
  }
  
  // Insert Test User so you can login immediately
  const testExists = await dbPromise.get("SELECT id FROM users WHERE username = 'student2'");
  if (!testExists) {
    const hashed = await bcrypt.hash('password123', 10);
    await dbPromise.run(
      "INSERT INTO users (username, email, password) VALUES ('student2', 'student2@example.com', ?)", [hashed]
    );
  }

  console.log('✅ SQLite Database connected successfully! (No passwords needed)');
  return dbPromise;
}

// Wrapper to make sqlite drop-in compatible with the existing mysql2 code
const db = {
  execute: async (sql, params = []) => {
    const database = await dbPromise;
    const isSelect = sql.trim().toUpperCase().startsWith('SELECT');
    if (isSelect) {
      const rows = await database.all(sql, params);
      return [rows]; // Return array wrapper like mysql2
    } else {
      const result = await database.run(sql, params);
      return [{ insertId: result.lastID, affectedRows: result.changes }];
    }
  }
};

initDb().catch(err => console.error('DB Init Error:', err));

module.exports = db;

const mysql = require('mysql2/promise');
const config = require('./index');

// Shared pool. Other UCP modules can `require('../config/db')` and reuse it.
const pool = mysql.createPool({
  ...config.db,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  dateStrings: false,
});

module.exports = pool;

const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config');

const signToken = (user) =>
  jwt.sign({ role: user.role }, config.jwt.secret, {
    subject: String(user.id),
    expiresIn: config.jwt.expiresIn,
    jwtid: crypto.randomUUID(),
    algorithm: 'HS256',
  });

const verifyToken = (token) =>
  jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] });

module.exports = { signToken, verifyToken };

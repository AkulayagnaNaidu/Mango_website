const axios = require('axios');

const http = axios.create({
  timeout: 30000,
  headers: { Accept: 'application/json' },
});

module.exports = http;

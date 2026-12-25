const app = require('./app');
const config = require('./config');

app.listen(config.port, () => {
  console.log(`UCP auth API listening on http://localhost:${config.port} (${config.env})`);
});

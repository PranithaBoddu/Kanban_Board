const http = require('http');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const app = require('./app');
const { initSocket } = require('./sockets/socketHandler');

async function startServer() {
  try {
    env.validateEnv();
    const conn = await connectDB(env.mongoUri);
    console.log(`MongoDB connected: ${conn.connection.host}`);

    const httpServer = http.createServer(app);
    const io = initSocket(httpServer);
    app.set('io', io);

    httpServer.listen(env.port, () => {
      console.log(`Server running in ${env.nodeEnv} mode on http://localhost:${env.port}`);
    });
  } catch (error) {
    console.error(`Startup failed: ${error.message}`);
    process.exit(1);
  }
}

startServer();

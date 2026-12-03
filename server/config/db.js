const mongoose = require('mongoose');

/**
 * Connects Mongoose to MongoDB using the provided connection string.
 */
async function connectDB(mongoUri) {
  if (!mongoUri) {
    throw new Error('MONGO_URI is required to connect to MongoDB');
  }

  const conn = await mongoose.connect(mongoUri);
  return conn;
}

/**
 * Closes the active Mongoose connection cleanly.
 */
async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = {
  connectDB,
  disconnectDB,
};

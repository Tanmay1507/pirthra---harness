import mongoose from 'mongoose';
import 'dotenv/config';

/**
 * Connects to MongoDB using MONGO_URL and logs connection status or troubleshooting hints.
 */
const connectDB = async (): Promise<void> => {
  try {
    const mongoURL = process.env.MONGO_URL;
    if (!mongoURL) {
      console.warn('⚠️ MongoDB connection variable (MONGO_URL) is missing from environment variables.');
      return;
    }

    const conn = await mongoose.connect(mongoURL);
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`❌ MongoDB Connection Error: ${message}`);
    if (message.includes('unauthorized') || message.includes('whitelist')) {
      console.error(
        "👉 Troubleshooting: Please ensure your current IP address is whitelisted in your MongoDB Atlas 'Network Access' settings."
      );
    }
  }
};

export default connectDB;

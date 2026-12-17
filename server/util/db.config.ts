import mongoose from "mongoose";
import "dotenv/config";

const connectDB = async ()=>{
    try{
        const mongoURL = process.env.MONGO_URL;
        if (!mongoURL){
             console.warn("⚠️ MongoDB connection variable (MONGO_URL) is missing from environment variables.");
      return;
        }
        const conn = await mongoose.connect(mongoURL);
    console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  } catch (error:any) {
    console.error(`❌ MongoDB Connection Error: ${error.message}`);
    if (error.message.includes("unauthorized") || error.message.includes("whitelist")) {
      console.error("👉 Troubleshooting: Please ensure your current IP address is whitelisted in your MongoDB Atlas 'Network Access' settings.");
    }
    }
}
export default connectDB;
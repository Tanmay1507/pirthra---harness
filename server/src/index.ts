import express , {Request , Response} from "express";
import "dotenv/config";
import { timeStamp } from "node:console";
import chatRouter from "./Router/chat"
import sessionsRouter from './Router/sessions'
import authRouter from './Router/auth'
import { requireAuth } from './middleware/auth'
// import cookieParser from "cookie-parser";
import connectDB from "../util/db.config"

const app = express();
const PORT : number = Number( process.env.PORT)|| 5000;

connectDB();
app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/chat", requireAuth, chatRouter);
app.use("/api/sessions", requireAuth, sessionsRouter);


app.use((req, res) => {
  res.status(404).json({ message: "❌ Route not found" });
});


app.use((err:any, req:any, res:any, next:any) => {
  console.error("🔥 GLOBAL ERROR:", err.stack);
  res.status(err.status || 500).json({
    message: err.message || "Internal server error",
    error: process.env.NODE_ENV === "development" ? err.stack : undefined,
  });
});


app.get ("/api/helth" , (req: Request,res:Response)=>{
    res.json({
        status :'ok',
        service :'pithra harness engine',
        timeStamp: new Date().toISOString(),

    });
    
});

app.listen(PORT ,'127.0.0.1',()=>{
    console.log(`Pithra server running on http://127.0.0.1:${PORT}`);
});

import express , {Request , Response} from "express";
import "dotenv/config";
import { timeStamp } from "node:console";

const app = express()
const PORT : number = Number( process.env.PORT)|| 5000;

app.use(express.json())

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

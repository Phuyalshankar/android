import { Router, type IRouter } from "express";
import healthRouter from "./health";
import dolphinRouter from "./dolphin";

const router: IRouter = Router();

router.use(healthRouter);
router.use(dolphinRouter);

export default router;

import { Router, type IRouter } from "express";
import healthRouter from "./health";
import paymobRouter from "./paymob";
import booksRouter from "./books";
import ebooksRouter from "./ebooks";
import adminEbooksRouter from "./adminEbooks";
import ordersRouter from "./orders";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/paymob", paymobRouter);
router.use("/books", booksRouter);
router.use("/ebooks", ebooksRouter);
router.use("/admin/ebooks", adminEbooksRouter);
router.use("/orders", ordersRouter);

export default router;

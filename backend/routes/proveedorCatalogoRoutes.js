import { Router } from "express";
import { getProveedoresCatalogo } from "../controllers/proveedorController.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

router.use(authenticate, authorize("admin", "operador", "repartidor"));
router.get("/", getProveedoresCatalogo);

export default router;

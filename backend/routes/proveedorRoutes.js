import { Router } from "express";
import {
  getAllProveedores,
  getProveedorById,
  createProveedor,
  updateProveedor,
  deleteProveedor,
  registrarMovimientoProveedor,
  cambiarEstadoProveedor,
  getHistorialProveedores,
  updateMovimientoProveedor,
  deleteMovimientoProveedor,
} from "../controllers/proveedorController.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

router.use(authenticate);

router.use(authorize("admin"));

router.get("/historial", getHistorialProveedores);
router.put("/movimientos/:id", updateMovimientoProveedor);
router.delete("/movimientos/:id", deleteMovimientoProveedor);
router.get("/", getAllProveedores);
router.get("/:id", getProveedorById);
router.post("/", createProveedor);
router.put("/:id", updateProveedor);
router.post("/:id/movimientos", registrarMovimientoProveedor);
router.patch("/:id/estado", cambiarEstadoProveedor);
router.delete("/:id", deleteProveedor);

export default router;

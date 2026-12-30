import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  createCompraProveedor,
  getCompraProveedor,
  getComprasProveedores,
  getHistorialPagosProveedor,
  getProveedoresParaCompras,
  getResumenComprasProveedores,
  getTransferenciasProveedor,
  registrarPagoCompraProveedor,
} from "../controllers/proveedorCompraController.js";

const router = Router();
router.use(authenticate, authorize("admin"));

router.get("/proveedores", getProveedoresParaCompras);
router.get("/resumen", getResumenComprasProveedores);
router.get("/transferencias", getTransferenciasProveedor);
router.get("/pagos", getHistorialPagosProveedor);
router.get("/compras", getComprasProveedores);
router.get("/compras/:id", getCompraProveedor);
router.post("/compras", createCompraProveedor);
router.post("/compras/:id/pagos", registrarPagoCompraProveedor);

export default router;

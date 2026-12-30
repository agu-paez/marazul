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
  actualizarPagoCompraProveedor,
  eliminarPagoCompraProveedor,
  updateCompraProveedor,
  deleteCompraProveedor,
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
router.put("/compras/:id", updateCompraProveedor);
router.delete("/compras/:id", deleteCompraProveedor);
router.post("/compras/:id/pagos", registrarPagoCompraProveedor);
router.put("/compras/:id/pagos/:pagoId", actualizarPagoCompraProveedor);
router.delete("/compras/:id/pagos/:pagoId", eliminarPagoCompraProveedor);

export default router;

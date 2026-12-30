import { Router } from "express";
import {
  getMarcas,
  getMarcasByProveedor,
  getMarcaById,
  createMarca,
  updateMarca,
  deleteMarca,
  generarPDFMarcasProductos,
} from "../controllers/marcaController.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();

router.use(authenticate);
router.use(authorize("admin"));

router.get("/", getMarcas);
router.get("/pdf", generarPDFMarcasProductos);
router.get("/proveedor/:proveedorId", getMarcasByProveedor);
router.get("/:id", getMarcaById);
router.post("/", createMarca);
router.put("/:id", updateMarca);
router.delete("/:id", deleteMarca);

export default router;

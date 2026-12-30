import { Op } from "sequelize";
import sequelize from "../config/database.js";
import {
  Proveedor,
  ProveedorCompra,
  ProveedorCompraPago,
  User,
} from "../models/index.js";
import {
  claveIdempotencia,
  finalizarOperacionIdempotente,
  iniciarOperacionIdempotente,
  responderOperacionRepetida,
} from "../utils/idempotencia.js";

const MAX_CENTS = 9_999_999_999_999;

const parseCents = (value, { allowBlank = false } = {}) => {
  if (allowBlank && (value === undefined || value === null || String(value).trim() === "")) return 0;
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
};

const centsFromDb = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round((amount + Number.EPSILON) * 100) : 0;
};

const toAmount = (cents) => (cents / 100).toFixed(2);

const validDateOnly = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const stateFromCents = (amountCents, paidCents) => {
  if (paidCents <= 0) return "pendiente";
  return paidCents >= amountCents ? "pagado" : "parcial";
};

const withPurchaseTotals = (purchase) => {
  const data = purchase.get ? purchase.get({ plain: true }) : purchase;
  const montoCents = centsFromDb(data.monto);
  const pagos = Array.isArray(data.pagos) ? data.pagos : [];
  const pagadoCents = pagos.reduce((total, pago) => total + centsFromDb(pago.total), 0);
  return {
    ...data,
    monto: toAmount(montoCents),
    monto_pagado: toAmount(pagadoCents),
    saldo_pendiente: toAmount(Math.max(montoCents - pagadoCents, 0)),
    estado: stateFromCents(montoCents, pagadoCents),
    pagos: pagos.map((pago) => ({
      ...pago,
      transferencia: toAmount(centsFromDb(pago.transferencia)),
      efectivo: toAmount(centsFromDb(pago.efectivo)),
      total: toAmount(centsFromDb(pago.total)),
      saldo_anterior: toAmount(centsFromDb(pago.saldo_anterior)),
      saldo_restante: toAmount(centsFromDb(pago.saldo_restante)),
    })),
  };
};

const purchaseIncludes = [
  { model: Proveedor, as: "proveedor", attributes: ["id", "nombre", "alias"] },
  {
    model: ProveedorCompraPago,
    as: "pagos",
    include: [{ model: User, as: "registrado_por", attributes: ["id", "nombre"] }],
  },
];

const paymentIncludes = [{
  model: ProveedorCompra,
  as: "compra",
  include: [{ model: Proveedor, as: "proveedor", attributes: ["id", "nombre", "alias"] }],
}];

const rollbackResponse = async (transaction, res, status, message) => {
  if (!transaction.finished) await transaction.rollback();
  return res.status(status).json({ message });
};

const errorResponse = async (transaction, res, error, fallback) => {
  if (transaction && !transaction.finished) await transaction.rollback();
  if (error.message?.includes("La operacion esta en curso")) {
    return res.status(409).json({ message: "La solicitud ya se está procesando. Intenta nuevamente." });
  }
  return res.status(500).json({ message: fallback, error: error.message });
};

export const getProveedoresParaCompras = async (_req, res) => {
  try {
    const proveedores = await Proveedor.findAll({
      where: { activo: true },
      attributes: ["id", "nombre", "alias"],
      order: [["nombre", "ASC"]],
    });
    return res.json(proveedores);
  } catch (error) {
    return res.status(500).json({ message: "Error al cargar proveedores", error: error.message });
  }
};

export const getResumenComprasProveedores = async (_req, res) => {
  try {
    const compras = await ProveedorCompra.findAll({
      attributes: ["monto"],
      include: [{ model: ProveedorCompraPago, as: "pagos", attributes: ["total"] }],
    });
    const resumen = compras.reduce((total, compra) => {
      const monto = centsFromDb(compra.monto);
      const pagado = (compra.pagos || []).reduce((suma, pago) => suma + centsFromDb(pago.total), 0);
      total.compras += monto;
      total.pagado += pagado;
      total.pendiente += Math.max(monto - pagado, 0);
      return total;
    }, { compras: 0, pagado: 0, pendiente: 0 });

    return res.json({
      total_compras: toAmount(resumen.compras),
      total_pagado: toAmount(resumen.pagado),
      total_pendiente: toAmount(resumen.pendiente),
      cantidad_compras: compras.length,
    });
  } catch (error) {
    return res.status(500).json({ message: "Error al obtener el resumen de proveedores", error: error.message });
  }
};

export const getComprasProveedores = async (req, res) => {
  try {
    const where = {};
    if (req.query.proveedorId !== undefined && req.query.proveedorId !== "") {
      const proveedorId = Number(req.query.proveedorId);
      if (!Number.isInteger(proveedorId) || proveedorId <= 0) {
        return res.status(400).json({ message: "El proveedor seleccionado no es válido" });
      }
      where.proveedorId = proveedorId;
    }
    if (req.query.desde || req.query.hasta) {
      if ((req.query.desde && !validDateOnly(req.query.desde)) || (req.query.hasta && !validDateOnly(req.query.hasta))) {
        return res.status(400).json({ message: "El filtro de fecha no es válido" });
      }
      where.fecha = {};
      if (req.query.desde) where.fecha[Op.gte] = req.query.desde;
      if (req.query.hasta) where.fecha[Op.lte] = req.query.hasta;
    }

    const compras = await ProveedorCompra.findAll({
      where,
      include: purchaseIncludes,
      order: [["fecha", "DESC"], ["id", "DESC"]],
    });
    let response = compras.map(withPurchaseTotals);
    if (req.query.estado) {
      const estado = String(req.query.estado).toLowerCase();
      if (!["pendiente", "parcial", "pagado"].includes(estado)) {
        return res.status(400).json({ message: "El estado seleccionado no es válido" });
      }
      response = response.filter((compra) => compra.estado === estado);
    }
    return res.json(response);
  } catch (error) {
    return res.status(500).json({ message: "Error al obtener las compras de proveedores", error: error.message });
  }
};

export const getCompraProveedor = async (req, res) => {
  try {
    const compraId = Number(req.params.id);
    if (!Number.isInteger(compraId) || compraId <= 0) return res.status(400).json({ message: "La compra no es válida" });
    const compra = await ProveedorCompra.findByPk(compraId, { include: purchaseIncludes });
    if (!compra) return res.status(404).json({ message: "Compra no encontrada" });
    return res.json(withPurchaseTotals(compra));
  } catch (error) {
    return res.status(500).json({ message: "Error al consultar la compra", error: error.message });
  }
};

export const createCompraProveedor = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const proveedorId = Number(req.body.proveedorId);
    const fecha = String(req.body.fecha || "");
    const montoCents = parseCents(req.body.monto);
    const observaciones = String(req.body.observaciones || "").trim();

    if (!Number.isInteger(proveedorId) || proveedorId <= 0) {
      return rollbackResponse(transaction, res, 400, "Selecciona un proveedor válido");
    }
    if (!validDateOnly(fecha)) return rollbackResponse(transaction, res, 400, "Ingresa una fecha de compra válida");
    if (montoCents === null || montoCents <= 0) return rollbackResponse(transaction, res, 400, "El monto de la compra debe ser mayor a cero y tener hasta dos decimales");
    if (observaciones.length > 2000) return rollbackResponse(transaction, res, 400, "Las observaciones no pueden superar los 2000 caracteres");

    const operacion = await iniciarOperacionIdempotente({
      clave: claveIdempotencia(req),
      operacion: "crear_compra_proveedor",
      transaction,
    });
    if (operacion.repetida) {
      await transaction.commit();
      return responderOperacionRepetida(res, operacion.resultado);
    }

    const proveedor = await Proveedor.findOne({
      where: { id: proveedorId, activo: true },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!proveedor) return rollbackResponse(transaction, res, 404, "El proveedor no existe o está inactivo");

    const compra = await ProveedorCompra.create({
      proveedorId,
      fecha,
      monto: toAmount(montoCents),
      observaciones: observaciones || null,
      creadoPorId: req.user.id,
    }, { transaction });

    const compraCompleta = await ProveedorCompra.findByPk(compra.id, { include: purchaseIncludes, transaction });
    const response = { message: "Compra registrada", compra: withPurchaseTotals(compraCompleta) };
    await finalizarOperacionIdempotente({ id: operacion.id, resultado: response, transaction });
    await transaction.commit();
    return res.status(201).json(response);
  } catch (error) {
    return errorResponse(transaction, res, error, "No se pudo registrar la compra");
  }
};

export const registrarPagoCompraProveedor = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const compraId = Number(req.params.id);
    const fechaPago = String(req.body.fecha_pago || "");
    const transferenciaCents = parseCents(req.body.transferencia, { allowBlank: true });
    const efectivoCents = parseCents(req.body.efectivo, { allowBlank: true });
    const observaciones = String(req.body.observaciones || "").trim();

    if (!Number.isInteger(compraId) || compraId <= 0) return rollbackResponse(transaction, res, 400, "La compra seleccionada no es válida");
    if (!validDateOnly(fechaPago)) return rollbackResponse(transaction, res, 400, "Ingresa una fecha de pago válida");
    if (transferenciaCents === null || efectivoCents === null) {
      return rollbackResponse(transaction, res, 400, "Los importes deben ser números válidos con hasta dos decimales");
    }
    if (transferenciaCents + efectivoCents <= 0) return rollbackResponse(transaction, res, 400, "Ingresa un importe de pago mayor a cero");
    if (observaciones.length > 2000) return rollbackResponse(transaction, res, 400, "Las observaciones no pueden superar los 2000 caracteres");

    const operacion = await iniciarOperacionIdempotente({
      clave: claveIdempotencia(req),
      operacion: "registrar_pago_compra_proveedor",
      transaction,
    });
    if (operacion.repetida) {
      await transaction.commit();
      return responderOperacionRepetida(res, operacion.resultado);
    }

    const compra = await ProveedorCompra.findByPk(compraId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!compra) return rollbackResponse(transaction, res, 404, "Compra no encontrada");

    const pagosExistentes = await ProveedorCompraPago.findAll({
      where: { compraId },
      attributes: ["total"],
      transaction,
    });
    const montoCents = centsFromDb(compra.monto);
    const pagadoCents = pagosExistentes.reduce((total, pago) => total + centsFromDb(pago.total), 0);
    const pendienteCents = Math.max(montoCents - pagadoCents, 0);
    const totalPagoCents = transferenciaCents + efectivoCents;

    if (pendienteCents <= 0) return rollbackResponse(transaction, res, 400, "Esta compra ya está totalmente pagada");
    if (totalPagoCents > pendienteCents) return rollbackResponse(transaction, res, 400, "El pago no puede superar el saldo pendiente");

    const saldoRestanteCents = pendienteCents - totalPagoCents;
    await ProveedorCompraPago.create({
      compraId,
      fecha_pago: fechaPago,
      transferencia: toAmount(transferenciaCents),
      efectivo: toAmount(efectivoCents),
      total: toAmount(totalPagoCents),
      saldo_anterior: toAmount(pendienteCents),
      saldo_restante: toAmount(saldoRestanteCents),
      observaciones: observaciones || null,
      registradoPorId: req.user.id,
    }, { transaction });

    const compraActualizada = await ProveedorCompra.findByPk(compraId, { include: purchaseIncludes, transaction });
    const response = { message: "Pago registrado", compra: withPurchaseTotals(compraActualizada) };
    await finalizarOperacionIdempotente({ id: operacion.id, resultado: response, transaction });
    await transaction.commit();
    return res.status(201).json(response);
  } catch (error) {
    return errorResponse(transaction, res, error, "No se pudo registrar el pago");
  }
};

export const getHistorialPagosProveedor = async (req, res) => {
  try {
    const where = {};
    if (req.query.desde || req.query.hasta) {
      if ((req.query.desde && !validDateOnly(req.query.desde)) || (req.query.hasta && !validDateOnly(req.query.hasta))) {
        return res.status(400).json({ message: "El filtro de fecha no es válido" });
      }
      where.fecha_pago = {};
      if (req.query.desde) where.fecha_pago[Op.gte] = req.query.desde;
      if (req.query.hasta) where.fecha_pago[Op.lte] = req.query.hasta;
    }

    const pagos = await ProveedorCompraPago.findAll({
      where,
      include: [
        ...paymentIncludes,
        { model: User, as: "registrado_por", attributes: ["id", "nombre"] },
      ],
      order: [["fecha_pago", "DESC"], ["id", "DESC"]],
    });
    let response = pagos.map((pago) => {
      const data = pago.get({ plain: true });
      return {
        ...data,
        transferencia: toAmount(centsFromDb(data.transferencia)),
        efectivo: toAmount(centsFromDb(data.efectivo)),
        total: toAmount(centsFromDb(data.total)),
        saldo_anterior: toAmount(centsFromDb(data.saldo_anterior)),
        saldo_restante: toAmount(centsFromDb(data.saldo_restante)),
      };
    });
    if (req.query.proveedorId) {
      const proveedorId = Number(req.query.proveedorId);
      if (!Number.isInteger(proveedorId) || proveedorId <= 0) return res.status(400).json({ message: "El proveedor seleccionado no es válido" });
      response = response.filter((pago) => Number(pago.compra?.proveedorId) === proveedorId);
    }
    return res.json(response);
  } catch (error) {
    return res.status(500).json({ message: "Error al obtener el historial de pagos", error: error.message });
  }
};

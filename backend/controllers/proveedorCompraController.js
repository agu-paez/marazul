import { Op } from "sequelize";
import sequelize from "../config/database.js";
import {
  Proveedor,
  ProveedorCompra,
  ProveedorCompraPago,
  User,
  Venta,
  ClientePago,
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

const leerTransferencias = (valor) => {
  let datos = valor || [];
  for (let intento = 0; intento < 2 && typeof datos === "string"; intento += 1) {
    try {
      datos = JSON.parse(datos);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(datos) && datos && typeof datos === "object") return [datos];
  return Array.isArray(datos) ? datos : [];
};

const transferenciasDisponibles = async ({ proveedor, desde, hasta, transaction, ignorarPagoId = null }) => {
  const [ventas, pagosClientes, comprasProveedor] = await Promise.all([
    Venta.findAll({
      where: { estado: "completada", fecha: { [Op.between]: [desde, hasta] } },
      attributes: ["fecha", "datos_transferencia", "datos_cheque", "datos_ercheck", "proveedorId"],
      transaction,
    }),
    ClientePago.findAll({
      where: {
        [Op.or]: [
          { fecha_pago: { [Op.between]: [desde, hasta] } },
          { [Op.and]: [{ fecha_pago: null }, { fecha: { [Op.between]: [desde, hasta] } }] },
        ],
      },
      attributes: ["fecha", "fecha_pago", "datos_transferencia", "datos_tarjeta", "datos_cheque", "datos_ercheck", "proveedorId"],
      transaction,
    }),
    ProveedorCompra.findAll({ where: { proveedorId: proveedor.id }, attributes: ["id"], transaction }),
  ]);

  const comprasIds = comprasProveedor.map((compra) => compra.id);
  const pagosAplicados = comprasIds.length
    ? await ProveedorCompraPago.findAll({
      where: {
        compraId: { [Op.in]: comprasIds },
        transferencia_desde: { [Op.ne]: null },
        transferencia_hasta: { [Op.ne]: null },
      },
      attributes: ["id", "transferencia_desde", "transferencia_hasta"],
      transaction,
    })
    : [];
  const rangosAplicados = pagosAplicados
    .filter((pago) => Number(pago.id) !== Number(ignorarPagoId))
    .map((pago) => ({
    desde: String(pago.transferencia_desde).slice(0, 10),
    hasta: String(pago.transferencia_hasta).slice(0, 10),
    }));
  const aliasProveedor = String(proveedor.alias || "").trim().toLowerCase();
  let totalCentavos = 0;
  let cantidad = 0;

  const acumular = (datos, fecha, proveedorFallback) => {
    for (const transferencia of leerTransferencias(datos)) {
      const proveedorId = Number(transferencia.proveedorId || proveedorFallback || 0);
      const alias = String(transferencia.alias || "").trim().toLowerCase();
      const coincideProveedor = proveedorId
        ? proveedorId === Number(proveedor.id)
        : Boolean(aliasProveedor && alias === aliasProveedor);
      if (!coincideProveedor) continue;
      const fechaTransferencia = String(transferencia.fecha || fecha || "").slice(0, 10);
      if (fechaTransferencia < desde || fechaTransferencia > hasta) continue;
      if (rangosAplicados.some((rango) => fechaTransferencia >= rango.desde && fechaTransferencia <= rango.hasta)) continue;
      const montoCentavos = parseCents(transferencia.monto);
      if (montoCentavos === null || montoCentavos <= 0) continue;
      totalCentavos += montoCentavos;
      cantidad += 1;
    }
  };

  for (const venta of ventas) {
    for (const campo of ["datos_transferencia", "datos_cheque", "datos_ercheck"]) {
      acumular(venta[campo], venta.fecha, venta.proveedorId);
    }
  }
  for (const pago of pagosClientes) {
    const fechaPago = pago.fecha_pago || pago.fecha;
    for (const campo of ["datos_transferencia", "datos_tarjeta", "datos_cheque", "datos_ercheck"]) {
      acumular(pago[campo], fechaPago, pago.proveedorId);
    }
  }

  return { totalCentavos, cantidad };
};

const recalcularSaldosCompra = async (compra, transaction) => {
  const pagos = await ProveedorCompraPago.findAll({
    where: { compraId: compra.id },
    order: [["fecha_pago", "ASC"], ["id", "ASC"]],
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  let saldo = centsFromDb(compra.monto);
  for (const pago of pagos) {
    const saldoAnterior = saldo;
    saldo = Math.max(saldo - centsFromDb(pago.total), 0);
    await pago.update({
      saldo_anterior: toAmount(saldoAnterior),
      saldo_restante: toAmount(saldo),
    }, { transaction });
  }
};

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

export const getTransferenciasProveedor = async (req, res) => {
  try {
    const proveedorId = Number(req.query.proveedorId);
    const desde = String(req.query.desde || "");
    const hasta = String(req.query.hasta || "");
    if (!Number.isInteger(proveedorId) || proveedorId <= 0) {
      return res.status(400).json({ message: "Selecciona un proveedor válido" });
    }
    if (!validDateOnly(desde) || !validDateOnly(hasta) || desde > hasta) {
      return res.status(400).json({ message: "Selecciona un rango de fechas válido" });
    }
    const ignorarPagoId = req.query.ignorarPagoId === undefined ? null : Number(req.query.ignorarPagoId);
    if (ignorarPagoId !== null && (!Number.isInteger(ignorarPagoId) || ignorarPagoId <= 0)) {
      return res.status(400).json({ message: "El pago seleccionado no es válido" });
    }
    const proveedor = await Proveedor.findByPk(proveedorId);
    if (!proveedor) return res.status(404).json({ message: "Proveedor no encontrado" });
    const resultado = await transferenciasDisponibles({ proveedor, desde, hasta, ignorarPagoId });
    return res.json({
      proveedorId,
      desde,
      hasta,
      total: toAmount(resultado.totalCentavos),
      cantidad: resultado.cantidad,
    });
  } catch (error) {
    return res.status(500).json({ message: "No se pudieron sumar las transferencias del proveedor", error: error.message });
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

export const updateCompraProveedor = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const compraId = Number(req.params.id);
    const proveedorId = Number(req.body.proveedorId);
    const fecha = String(req.body.fecha || "");
    const montoCents = parseCents(req.body.monto);
    const observaciones = String(req.body.observaciones || "").trim();

    if (!Number.isInteger(compraId) || compraId <= 0) return rollbackResponse(transaction, res, 400, "La compra seleccionada no es válida");
    if (!Number.isInteger(proveedorId) || proveedorId <= 0) return rollbackResponse(transaction, res, 400, "Selecciona un proveedor válido");
    if (!validDateOnly(fecha)) return rollbackResponse(transaction, res, 400, "Ingresa una fecha de compra válida");
    if (montoCents === null || montoCents <= 0) return rollbackResponse(transaction, res, 400, "El monto de la compra debe ser mayor a cero y tener hasta dos decimales");
    if (observaciones.length > 2000) return rollbackResponse(transaction, res, 400, "Las observaciones no pueden superar los 2000 caracteres");

    const compra = await ProveedorCompra.findByPk(compraId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!compra) return rollbackResponse(transaction, res, 404, "Compra no encontrada");

    const cantidadPagos = await ProveedorCompraPago.count({ where: { compraId }, transaction });
    if (cantidadPagos > 0) {
      return rollbackResponse(transaction, res, 409, "No se puede editar una compra que ya tiene pagos. El historial de pagos debe conservarse sin cambios.");
    }

    const proveedor = await Proveedor.findOne({
      where: { id: proveedorId, activo: true },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!proveedor) return rollbackResponse(transaction, res, 404, "El proveedor no existe o está inactivo");

    await compra.update({
      proveedorId,
      fecha,
      monto: toAmount(montoCents),
      observaciones: observaciones || null,
    }, { transaction });
    const compraCompleta = await ProveedorCompra.findByPk(compra.id, { include: purchaseIncludes, transaction });
    await transaction.commit();
    return res.json({ message: "Compra actualizada", compra: withPurchaseTotals(compraCompleta) });
  } catch (error) {
    return errorResponse(transaction, res, error, "No se pudo actualizar la compra");
  }
};

export const deleteCompraProveedor = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const compraId = Number(req.params.id);
    if (!Number.isInteger(compraId) || compraId <= 0) return rollbackResponse(transaction, res, 400, "La compra seleccionada no es válida");
    const compra = await ProveedorCompra.findByPk(compraId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!compra) return rollbackResponse(transaction, res, 404, "Compra no encontrada");

    const cantidadPagos = await ProveedorCompraPago.count({ where: { compraId }, transaction });
    if (cantidadPagos > 0) {
      return rollbackResponse(transaction, res, 409, "No se puede eliminar una compra que tiene pagos asociados. El historial debe conservarse.");
    }

    await compra.destroy({ transaction });
    await transaction.commit();
    return res.json({ message: "Compra eliminada", id: compraId });
  } catch (error) {
    return errorResponse(transaction, res, error, "No se pudo eliminar la compra");
  }
};

export const registrarPagoCompraProveedor = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const compraId = Number(req.params.id);
    const fechaPago = String(req.body.fecha_pago || "");
    const rangoDesde = String(req.body.transferencia_desde || "");
    const rangoHasta = String(req.body.transferencia_hasta || "");
    const tieneRango = Boolean(rangoDesde || rangoHasta);
    const transferenciaManualCents = parseCents(req.body.transferencia, { allowBlank: true });
    const efectivoCents = parseCents(req.body.efectivo, { allowBlank: true });
    const observaciones = String(req.body.observaciones || "").trim();

    if (!Number.isInteger(compraId) || compraId <= 0) return rollbackResponse(transaction, res, 400, "La compra seleccionada no es válida");
    if (!validDateOnly(fechaPago)) return rollbackResponse(transaction, res, 400, "Ingresa una fecha de pago válida");
    if (transferenciaManualCents === null || efectivoCents === null) {
      return rollbackResponse(transaction, res, 400, "Los importes deben ser números válidos con hasta dos decimales");
    }
    if (tieneRango && (!validDateOnly(rangoDesde) || !validDateOnly(rangoHasta) || rangoDesde > rangoHasta)) {
      return rollbackResponse(transaction, res, 400, "Selecciona un rango válido para las transferencias");
    }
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

    const proveedor = await Proveedor.findByPk(compra.proveedorId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!proveedor) return rollbackResponse(transaction, res, 404, "Proveedor no encontrado");
    const transferencias = tieneRango
      ? await transferenciasDisponibles({ proveedor, desde: rangoDesde, hasta: rangoHasta, transaction })
      : { totalCentavos: transferenciaManualCents, cantidad: 0 };
    const transferenciaCents = transferencias.totalCentavos;
    const totalPagoCents = transferenciaCents + efectivoCents;
    if (totalPagoCents <= 0) return rollbackResponse(transaction, res, 400, "El rango seleccionado no tiene transferencias pendientes y no ingresaste efectivo");

    const pagosExistentes = await ProveedorCompraPago.findAll({
      where: { compraId },
      attributes: ["total"],
      transaction,
    });
    const montoCents = centsFromDb(compra.monto);
    const pagadoCents = pagosExistentes.reduce((total, pago) => total + centsFromDb(pago.total), 0);
    const pendienteCents = Math.max(montoCents - pagadoCents, 0);

    if (pendienteCents <= 0) return rollbackResponse(transaction, res, 400, "Esta compra ya está totalmente pagada");
    if (totalPagoCents > pendienteCents) return rollbackResponse(transaction, res, 400, "El pago no puede superar el saldo pendiente");

    const saldoRestanteCents = pendienteCents - totalPagoCents;
    await ProveedorCompraPago.create({
      compraId,
      fecha_pago: fechaPago,
      transferencia: toAmount(transferenciaCents),
      efectivo: toAmount(efectivoCents),
      transferencia_desde: tieneRango && transferencias.cantidad > 0 ? rangoDesde : null,
      transferencia_hasta: tieneRango && transferencias.cantidad > 0 ? rangoHasta : null,
      total: toAmount(totalPagoCents),
      saldo_anterior: toAmount(pendienteCents),
      saldo_restante: toAmount(saldoRestanteCents),
      observaciones: observaciones || null,
      registradoPorId: req.user.id,
    }, { transaction });

    if (tieneRango && transferencias.cantidad > 0) {
      await proveedor.update({
        transferencias_liquidadas: toAmount(centsFromDb(proveedor.transferencias_liquidadas) + transferenciaCents),
      }, { transaction });
    }

    const compraActualizada = await ProveedorCompra.findByPk(compraId, { include: purchaseIncludes, transaction });
    const response = { message: "Pago registrado", compra: withPurchaseTotals(compraActualizada) };
    await finalizarOperacionIdempotente({ id: operacion.id, resultado: response, transaction });
    await transaction.commit();
    return res.status(201).json(response);
  } catch (error) {
    return errorResponse(transaction, res, error, "No se pudo registrar el pago");
  }
};

export const actualizarPagoCompraProveedor = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const compraId = Number(req.params.id);
    const pagoId = Number(req.params.pagoId);
    const fechaPago = String(req.body.fecha_pago || "");
    const rangoDesde = String(req.body.transferencia_desde || "");
    const rangoHasta = String(req.body.transferencia_hasta || "");
    const tieneRango = Boolean(rangoDesde || rangoHasta);
    const transferenciaManualCents = parseCents(req.body.transferencia, { allowBlank: true });
    const efectivoCents = parseCents(req.body.efectivo, { allowBlank: true });
    const observaciones = String(req.body.observaciones || "").trim();

    if (!Number.isInteger(compraId) || compraId <= 0 || !Number.isInteger(pagoId) || pagoId <= 0) {
      return rollbackResponse(transaction, res, 400, "El pago seleccionado no es válido");
    }
    if (!validDateOnly(fechaPago)) return rollbackResponse(transaction, res, 400, "Ingresa una fecha de pago válida");
    if (transferenciaManualCents === null || efectivoCents === null) {
      return rollbackResponse(transaction, res, 400, "Los importes deben ser números válidos con hasta dos decimales");
    }
    if (tieneRango && (!validDateOnly(rangoDesde) || !validDateOnly(rangoHasta) || rangoDesde > rangoHasta)) {
      return rollbackResponse(transaction, res, 400, "Selecciona un rango válido para las transferencias");
    }
    if (observaciones.length > 2000) return rollbackResponse(transaction, res, 400, "Las observaciones no pueden superar los 2000 caracteres");

    const compra = await ProveedorCompra.findByPk(compraId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!compra) return rollbackResponse(transaction, res, 404, "Compra no encontrada");
    const pago = await ProveedorCompraPago.findOne({
      where: { id: pagoId, compraId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!pago) return rollbackResponse(transaction, res, 404, "Pago no encontrado");

    const proveedor = await Proveedor.findByPk(compra.proveedorId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!proveedor) return rollbackResponse(transaction, res, 404, "Proveedor no encontrado");
    const transferencias = tieneRango
      ? await transferenciasDisponibles({ proveedor, desde: rangoDesde, hasta: rangoHasta, transaction, ignorarPagoId: pago.id })
      : { totalCentavos: transferenciaManualCents, cantidad: 0 };
    const transferenciaCents = transferencias.totalCentavos;
    const totalPagoCents = transferenciaCents + efectivoCents;
    if (totalPagoCents <= 0) return rollbackResponse(transaction, res, 400, "El pago debe tener una transferencia o un envío de efectivo mayor a cero");

    const otrosPagos = await ProveedorCompraPago.findAll({
      where: { compraId, id: { [Op.ne]: pago.id } },
      attributes: ["total"],
      transaction,
    });
    const totalOtrosPagos = otrosPagos.reduce((total, otroPago) => total + centsFromDb(otroPago.total), 0);
    const disponibleCents = Math.max(centsFromDb(compra.monto) - totalOtrosPagos, 0);
    if (totalPagoCents > disponibleCents) {
      return rollbackResponse(transaction, res, 400, "El pago actualizado supera el saldo que queda disponible en la compra");
    }

    const transferenciaAnteriorAplicada = pago.transferencia_desde && pago.transferencia_hasta
      ? centsFromDb(pago.transferencia)
      : 0;
    const transferenciaNuevaAplicada = tieneRango && transferencias.cantidad > 0 ? transferenciaCents : 0;
    const transferenciasLiquidadas = Math.max(
      centsFromDb(proveedor.transferencias_liquidadas) - transferenciaAnteriorAplicada + transferenciaNuevaAplicada,
      0,
    );

    await pago.update({
      fecha_pago: fechaPago,
      transferencia: toAmount(transferenciaCents),
      efectivo: toAmount(efectivoCents),
      transferencia_desde: transferenciaNuevaAplicada > 0 ? rangoDesde : null,
      transferencia_hasta: transferenciaNuevaAplicada > 0 ? rangoHasta : null,
      total: toAmount(totalPagoCents),
      observaciones: observaciones || null,
    }, { transaction });
    await proveedor.update({ transferencias_liquidadas: toAmount(transferenciasLiquidadas) }, { transaction });
    await recalcularSaldosCompra(compra, transaction);

    const compraActualizada = await ProveedorCompra.findByPk(compra.id, { include: purchaseIncludes, transaction });
    await transaction.commit();
    return res.json({ message: "Pago actualizado", compra: withPurchaseTotals(compraActualizada) });
  } catch (error) {
    return errorResponse(transaction, res, error, "No se pudo actualizar el pago");
  }
};

export const eliminarPagoCompraProveedor = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const compraId = Number(req.params.id);
    const pagoId = Number(req.params.pagoId);
    if (!Number.isInteger(compraId) || compraId <= 0 || !Number.isInteger(pagoId) || pagoId <= 0) {
      return rollbackResponse(transaction, res, 400, "El pago seleccionado no es válido");
    }
    const compra = await ProveedorCompra.findByPk(compraId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!compra) return rollbackResponse(transaction, res, 404, "Compra no encontrada");
    const pago = await ProveedorCompraPago.findOne({
      where: { id: pagoId, compraId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!pago) return rollbackResponse(transaction, res, 404, "Pago no encontrado");

    const proveedor = await Proveedor.findByPk(compra.proveedorId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!proveedor) return rollbackResponse(transaction, res, 404, "Proveedor no encontrado");
    const transferenciaAplicada = pago.transferencia_desde && pago.transferencia_hasta
      ? centsFromDb(pago.transferencia)
      : 0;
    await pago.destroy({ transaction });
    if (transferenciaAplicada > 0) {
      await proveedor.update({
        transferencias_liquidadas: toAmount(Math.max(centsFromDb(proveedor.transferencias_liquidadas) - transferenciaAplicada, 0)),
      }, { transaction });
    }
    await recalcularSaldosCompra(compra, transaction);
    const compraActualizada = await ProveedorCompra.findByPk(compra.id, { include: purchaseIncludes, transaction });
    await transaction.commit();
    return res.json({ message: "Pago eliminado", compra: withPurchaseTotals(compraActualizada) });
  } catch (error) {
    return errorResponse(transaction, res, error, "No se pudo eliminar el pago");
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

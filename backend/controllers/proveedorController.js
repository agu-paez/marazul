import { Op } from "sequelize";
import { Proveedor, Marca, Producto, Venta, ClientePago, ProveedorMovimiento, ProveedorCompra, ProveedorCompraPago } from "../models/index.js";
import sequelize from "../config/database.js";
import { getFechaLocal } from "../utils/fecha.js";

export const getAllProveedores = async (req, res) => {
  try {
    const proveedores = await Proveedor.findAll({
      include: [{
        model: Marca,
        include: [{ model: Producto, attributes: ["id", "nombre", "precio", "stock"] }],
      }],
      where: req.query.incluirInactivos === "true" ? undefined : { activo: true },
    });

    const ventas = await Venta.findAll({
      where: { estado: "completada" },
      attributes: ["datos_transferencia", "datos_cheque", "datos_ercheck", "proveedorId"],
    });
    const pagosClientes = await ClientePago.findAll({
      attributes: ["datos_transferencia", "datos_tarjeta", "datos_cheque", "datos_ercheck"],
    });
    const transferenciasPorProveedor = new Map();
    const proveedoresPorAlias = new Map(proveedores
      .filter((proveedor) => proveedor.alias)
      .map((proveedor) => [String(proveedor.alias).trim().toLowerCase(), proveedor.id]));

    const acumularDatos = (datos, proveedorFallback) => {
      let transferencias = datos || [];
      if (typeof transferencias === "string") {
        try {
          transferencias = JSON.parse(transferencias);
        } catch {
          transferencias = [];
        }
      }
      if (!Array.isArray(transferencias) && transferencias && typeof transferencias === "object") {
        transferencias = [transferencias];
      }
      for (const transferencia of Array.isArray(transferencias) ? transferencias : []) {
        const proveedorId = transferencia.proveedorId || proveedorFallback;
        const monto = parseFloat(transferencia.monto) || 0;
        if (proveedorId && monto > 0) {
          transferenciasPorProveedor.set(
            Number(proveedorId),
            (transferenciasPorProveedor.get(Number(proveedorId)) || 0) + monto
          );
        }
      }
    };

    for (const venta of ventas) {
      acumularDatos(venta.datos_transferencia, venta.proveedorId);
      acumularDatos(venta.datos_cheque, venta.proveedorId);
      acumularDatos(venta.datos_ercheck, venta.proveedorId);
    }

    for (const pago of pagosClientes) {
      for (const datos of [pago.datos_transferencia, pago.datos_tarjeta, pago.datos_cheque, pago.datos_ercheck]) {
        let transferencias = datos || [];
        if (typeof transferencias === "string") {
          try {
            transferencias = JSON.parse(transferencias);
            if (typeof transferencias === "string") transferencias = JSON.parse(transferencias);
          } catch {
            transferencias = [];
          }
        }
        if (!Array.isArray(transferencias) && transferencias && typeof transferencias === "object") {
          transferencias = [transferencias];
        }

        for (const transferencia of Array.isArray(transferencias) ? transferencias : []) {
          const proveedorId = transferencia.proveedorId || proveedoresPorAlias.get(String(transferencia.alias || "").trim().toLowerCase());
          const monto = parseFloat(transferencia.monto) || 0;
          if (proveedorId && monto > 0) {
            transferenciasPorProveedor.set(
              Number(proveedorId),
              (transferenciasPorProveedor.get(Number(proveedorId)) || 0) + monto
            );
          }
        }
      }
    }

    const resumenCompras = new Map();
    if (req.userRole === "admin" && proveedores.length > 0) {
      const compras = await ProveedorCompra.findAll({
        where: { proveedorId: { [Op.in]: proveedores.map((proveedor) => proveedor.id) } },
        attributes: ["id", "proveedorId", "monto"],
        include: [{ model: ProveedorCompraPago, as: "pagos", attributes: ["total"] }],
      });
      for (const compra of compras) {
        const resumen = resumenCompras.get(compra.proveedorId) || { compras: 0, pagos: 0 };
        resumen.compras += Math.round((Number(compra.monto) || 0) * 100);
        resumen.pagos += (compra.pagos || []).reduce((total, pago) => total + Math.round((Number(pago.total) || 0) * 100), 0);
        resumenCompras.set(compra.proveedorId, resumen);
      }
    }

    return res.json(proveedores.map((proveedor) => {
      const transferenciasHistorial = Math.max(
        (transferenciasPorProveedor.get(proveedor.id) || 0) - (Number(proveedor.transferencias_liquidadas) || 0),
        0,
      );
      const diferenciaBase = (Number(proveedor.dinero_ventas) || 0)
        - Math.abs(Number(proveedor.mercaderias_compradas) || 0)
        + (Number(proveedor.diferencia_acumulada) || 0)
        + transferenciasHistorial;
      const resumen = resumenCompras.get(proveedor.id) || { compras: 0, pagos: 0 };
      const saldoCompras = Math.max(resumen.compras - resumen.pagos, 0);
      return {
        ...proveedor.toJSON(),
        transferencias_historial: transferenciasHistorial,
        ...(req.userRole === "admin" ? {
          compras_total: resumen.compras / 100,
          pagos_total: resumen.pagos / 100,
          saldo_compras: saldoCompras / 100,
          diferencia_con_compras: Math.round((diferenciaBase * 100) + resumen.pagos - resumen.compras) / 100,
        } : {}),
      };
    }));
  } catch (error) {
    res.status(500).json({ message: "Error al obtener proveedores", error: error.message });
  }
};

export const getProveedoresCatalogo = async (_req, res) => {
  try {
    const proveedores = await Proveedor.findAll({
      where: { activo: true },
      attributes: ["id", "nombre", "alias"],
      order: [["nombre", "ASC"]],
    });
    return res.json(proveedores);
  } catch (error) {
    return res.status(500).json({ message: "Error al obtener el catálogo de proveedores", error: error.message });
  }
};

export const getProveedorById = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id, {
      include: [{ model: Marca, include: [{ model: Producto }] }],
    });
    if (!proveedor) {
      return res.status(404).json({ message: "Proveedor no encontrado" });
    }
    res.json(proveedor);
  } catch (error) {
    res.status(500).json({ message: "Error al obtener proveedor", error: error.message });
  }
};

export const createProveedor = async (req, res) => {
  try {
    const { nombre, telefono, direccion, email, alias, tipo_producto } = req.body;

    const proveedor = await Proveedor.create({
      nombre,
      telefono,
      direccion,
      email,
      alias,
      tipo_producto,
    });

    res.status(201).json({ message: "Proveedor creado", proveedor });
  } catch (error) {
    res.status(500).json({ message: "Error al crear proveedor", error: error.message });
  }
};

export const updateProveedor = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id);
    if (!proveedor) {
      return res.status(404).json({ message: "Proveedor no encontrado" });
    }

    await proveedor.update(req.body);
    res.json({ message: "Proveedor actualizado", proveedor });
  } catch (error) {
    res.status(500).json({ message: "Error al actualizar proveedor", error: error.message });
  }
};

export const registrarMovimientoProveedor = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id);
    if (!proveedor) return res.status(404).json({ message: "Proveedor no encontrado" });

    const compras = Math.abs(Number(req.body.mercaderias_compradas || 0));
    const ventas = Number(req.body.dinero_ventas || 0);
    if (!Number.isFinite(compras) || !Number.isFinite(ventas)) {
      return res.status(400).json({ message: "Los montos no son validos" });
    }
    const transferencias = Number(req.body.transferencias ?? req.body.transferencias_historial ?? 0);
    if (!Number.isFinite(transferencias) || transferencias < 0) {
      return res.status(400).json({ message: "El monto de transferencias no es valido" });
    }
    const saldoAnterior = -(Math.abs(Number(proveedor.mercaderias_compradas)) || 0)
      + (Number(proveedor.dinero_ventas) || 0)
      + (Number(proveedor.diferencia_acumulada) || 0)
      + transferencias;
    const diferencia = ventas - compras;
    const saldoActual = saldoAnterior + diferencia;
    const movimiento = await ProveedorMovimiento.create({
      fecha: req.body.fecha || getFechaLocal(),
      proveedorId: proveedor.id,
      mercaderias_compradas: compras,
      dinero_ventas: ventas,
      diferencia,
      saldo_anterior: saldoAnterior,
      transferencias,
      saldo_actual: saldoActual,
    });
    await proveedor.update({
      mercaderias_compradas: 0,
      dinero_ventas: 0,
      diferencia_acumulada: (Number(proveedor.diferencia_acumulada) || 0) + diferencia,
      transferencias_liquidadas: (Number(proveedor.transferencias_liquidadas) || 0) + transferencias,
    });
    res.status(201).json({ message: "Movimiento de proveedor registrado", movimiento });
  } catch (error) {
    res.status(500).json({ message: "Error al registrar movimiento del proveedor", error: error.message });
  }
};

export const getHistorialProveedores = async (req, res) => {
  try {
    const movimientos = await ProveedorMovimiento.findAll({
      include: [{ model: Proveedor, as: "proveedor", attributes: ["id", "nombre", "alias"] }],
      order: [["fecha", "DESC"], ["createdAt", "DESC"]],
    });
    res.json(movimientos);
  } catch (error) {
    res.status(500).json({ message: "Error al obtener historial de proveedores", error: error.message });
  }
};

export const updateMovimientoProveedor = async (req, res) => {
  try {
    const movimiento = await ProveedorMovimiento.findByPk(req.params.id);
    if (!movimiento) {
      return res.status(404).json({ message: "Movimiento no encontrado" });
    }

    const compras = Math.abs(Number(req.body.mercaderias_compradas ?? movimiento.mercaderias_compradas) || 0);
    const ventas = Number(req.body.dinero_ventas ?? movimiento.dinero_ventas) || 0;
    const transferencias = Number(req.body.transferencias ?? movimiento.transferencias) ?? 0;
    if (!Number.isFinite(compras) || !Number.isFinite(ventas) || !Number.isFinite(transferencias) || transferencias < 0) {
      return res.status(400).json({ message: "Los montos no son validos" });
    }
    const diferencia = ventas - compras;
    const saldoActual = (Number(movimiento.saldo_anterior) || 0) + diferencia;

    await movimiento.update({
      fecha: req.body.fecha || movimiento.fecha,
      mercaderias_compradas: compras,
      dinero_ventas: ventas,
      transferencias,
      diferencia,
      saldo_actual: saldoActual,
    });
    res.json({ message: "Movimiento actualizado", movimiento });
  } catch (error) {
    res.status(500).json({ message: "Error al actualizar movimiento de proveedor", error: error.message });
  }
};

export const deleteMovimientoProveedor = async (req, res) => {
  try {
    const movimiento = await ProveedorMovimiento.findByPk(req.params.id);
    if (!movimiento) {
      return res.status(404).json({ message: "Movimiento no encontrado" });
    }

    const proveedor = await Proveedor.findByPk(movimiento.proveedorId);
    if (proveedor) {
      await proveedor.update({
        diferencia_acumulada: Math.max((Number(proveedor.diferencia_acumulada) || 0) - Number(movimiento.diferencia || 0), 0),
        transferencias_liquidadas: Math.max((Number(proveedor.transferencias_liquidadas) || 0) - Number(movimiento.transferencias || 0), 0),
      });
    }

    await movimiento.destroy();
    res.json({ message: "Movimiento eliminado" });
  } catch (error) {
    res.status(500).json({ message: "Error al eliminar movimiento de proveedor", error: error.message });
  }
};

export const cambiarEstadoProveedor = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id);
    if (!proveedor) {
      return res.status(404).json({ message: "Proveedor no encontrado" });
    }

    await proveedor.update({ activo: !proveedor.activo });
    res.json({
      message: proveedor.activo ? "Proveedor activado" : "Proveedor desactivado",
      proveedor,
    });
  } catch (error) {
    res.status(500).json({ message: "Error al cambiar el estado del proveedor", error: error.message });
  }
};

export const deleteProveedor = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const proveedor = await Proveedor.findByPk(req.params.id, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!proveedor) {
      await transaction.rollback();
      return res.status(404).json({ message: "Proveedor no encontrado" });
    }

    const comprasRegistradas = await ProveedorCompra.count({
      where: { proveedorId: proveedor.id },
      transaction,
    });
    if (comprasRegistradas > 0) {
      await transaction.rollback();
      return res.status(409).json({
        message: "No se puede eliminar este proveedor porque tiene compras e historial de pagos registrados. Desactívalo para conservar el historial.",
      });
    }

    // Preserve historical records while removing the supplier and its brands.
    await Venta.update({ proveedorId: null }, { where: { proveedorId: proveedor.id }, transaction });
    await ClientePago.update({ proveedorId: null }, { where: { proveedorId: proveedor.id }, transaction });
    await ProveedorMovimiento.destroy({ where: { proveedorId: proveedor.id }, transaction });

    const marcas = await Marca.findAll({ where: { proveedorId: proveedor.id }, transaction });
    for (const marca of marcas) {
      await Producto.update({ marcaId: null }, { where: { marcaId: marca.id }, transaction });
      await marca.destroy({ transaction });
    }
    await proveedor.destroy({ transaction });
    await transaction.commit();
    res.json({ message: "Proveedor eliminado" });
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    res.status(500).json({ message: "Error al eliminar proveedor", error: error.message });
  }
};

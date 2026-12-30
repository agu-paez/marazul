import { useEffect, useRef, useState } from "react";
import { proveedorComprasAPI } from "../api";
import "./ProveedoresCompras.css";

const fechaLocal = () => {
  const hoy = new Date();
  const year = hoy.getFullYear();
  const month = String(hoy.getMonth() + 1).padStart(2, "0");
  const day = String(hoy.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const nuevaClaveIdempotencia = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `proveedor-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const moneda = (value) => new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  minimumFractionDigits: 2,
}).format(Number(value) || 0);

const leerCentavos = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return 0;
  const numero = Number(value);
  return Number.isFinite(numero) && numero >= 0
    ? Math.round((numero + Number.EPSILON) * 100)
    : null;
};

const desdeCentavos = (value) => (value / 100).toFixed(2);

const estadoLabel = (estado) => ({
  pendiente: "Pendiente",
  parcial: "Parcial",
  pagado: "Pagado",
}[estado] || estado || "Pendiente");

const mensajeError = (error, fallback) => error.response?.data?.message || error.message || fallback;

export default function ProveedoresCompras({
  proveedorId,
  proveedorNombre,
  vistaInicial = "compras",
  abrirCompraAlMontar = false,
  abrirPagoAlMontar = false,
  onMovimientoActualizado,
  onClose,
}) {
  const [proveedores, setProveedores] = useState([]);
  const [resumen, setResumen] = useState({ total_compras: 0, total_pagado: 0, total_pendiente: 0 });
  const [compras, setCompras] = useState([]);
  const [comprasPendientes, setComprasPendientes] = useState([]);
  const [pagos, setPagos] = useState([]);
  const [pestana, setPestana] = useState(vistaInicial);
  const [filtros, setFiltros] = useState({ proveedorId: String(proveedorId || ""), desde: "", hasta: "", estado: "" });
  const [modalCompra, setModalCompra] = useState(false);
  const [compraEditando, setCompraEditando] = useState(null);
  const [compraSeleccionada, setCompraSeleccionada] = useState(null);
  const [pagoEditando, setPagoEditando] = useState(null);
  const [detalleCompra, setDetalleCompra] = useState(null);
  const [formCompra, setFormCompra] = useState({ fecha: fechaLocal(), proveedorId: "", monto: "", observaciones: "" });
  const [formPago, setFormPago] = useState({
    fecha_pago: fechaLocal(),
    transferencia_desde: "",
    transferencia_hasta: "",
    transferencia: "",
    efectivo: "",
    observaciones: "",
  });
  const [transferenciasPeriodo, setTransferenciasPeriodo] = useState({ total: "0.00", cantidad: 0 });
  const [cargandoTransferencias, setCargandoTransferencias] = useState(false);
  const [errorTransferencias, setErrorTransferencias] = useState("");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const claveCompra = useRef(nuevaClaveIdempotencia());
  const clavePago = useRef(nuevaClaveIdempotencia());
  const proveedorIdFiltro = proveedorId || filtros.proveedorId;

  const cargarProveedores = async () => {
    const response = await proveedorComprasAPI.getProveedores();
    setProveedores(response.data);
  };

  const cargarResumen = async () => {
    const response = await proveedorComprasAPI.getResumen();
    setResumen(response.data);
  };

  const cargarCompras = async (filtrosActuales = filtros) => {
    const params = Object.fromEntries(Object.entries(filtrosActuales).filter(([, value]) => value));
    const response = await proveedorComprasAPI.getCompras(params);
    setCompras(response.data);
    return response.data;
  };

  const cargarPagos = async (filtrosActuales = filtros) => {
    const params = Object.fromEntries(
      Object.entries(filtrosActuales)
        .filter(([key, value]) => key !== "estado" && value),
    );
    const response = await proveedorComprasAPI.getPagos(params);
    setPagos(response.data);
    return response.data;
  };

  const cargarComprasPendientes = async () => {
    const response = await proveedorComprasAPI.getCompras(proveedorIdFiltro ? { proveedorId: proveedorIdFiltro } : {});
    const pendientes = response.data.filter((compra) => compra.estado !== "pagado");
    setComprasPendientes(pendientes);
    return pendientes;
  };

  const cargarTodo = async (filtrosActuales = filtros) => {
    setCargando(true);
    setError("");
    try {
      const [, , comprasCargadas] = await Promise.all([
        cargarProveedores(),
        cargarResumen(),
        cargarCompras(filtrosActuales),
        cargarPagos(filtrosActuales),
        cargarComprasPendientes(),
      ]);
      return comprasCargadas;
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudieron cargar las compras de proveedores."));
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    let vigente = true;
    cargarTodo().then((comprasCargadas) => {
      if (!vigente || !Array.isArray(comprasCargadas)) return;
      if (abrirCompraAlMontar) {
        abrirNuevaCompra();
      } else if (abrirPagoAlMontar) {
        const compraPendiente = comprasCargadas.find((compra) => compra.estado !== "pagado");
        if (compraPendiente) abrirRegistroPago(compraPendiente);
        else setError("Este proveedor no tiene compras con deuda pendiente.");
      }
    });
    return () => { vigente = false; };
  }, []);

  useEffect(() => {
    if (cargando) return;
    cargarCompras().catch((requestError) => setError(mensajeError(requestError, "No se pudo filtrar el historial.")));
    cargarPagos().catch((requestError) => setError(mensajeError(requestError, "No se pudo filtrar el historial de pagos.")));
    cargarComprasPendientes().catch((requestError) => setError(mensajeError(requestError, "No se pudo consultar la deuda pendiente del proveedor.")));
  }, [filtros]);

  const abrirNuevaCompra = () => {
    setError("");
    setCompraEditando(null);
    setFormCompra({ fecha: fechaLocal(), proveedorId: String(proveedorId || ""), monto: "", observaciones: "" });
    claveCompra.current = nuevaClaveIdempotencia();
    setModalCompra(true);
  };

  const abrirEditarCompra = (compra) => {
    setError("");
    setCompraEditando(compra);
    setFormCompra({
      fecha: compra.fecha,
      proveedorId: String(compra.proveedorId),
      monto: String(compra.monto),
      observaciones: compra.observaciones || "",
    });
    setModalCompra(true);
  };

  const abrirPagoPendiente = async () => {
    setError("");
    try {
      const params = proveedorIdFiltro ? { proveedorId: proveedorIdFiltro } : {};
      const response = await proveedorComprasAPI.getCompras(params);
      const pendientes = response.data.filter((compra) => compra.estado !== "pagado");
      setComprasPendientes(pendientes);
      const compraPendiente = pendientes[0];
      if (!compraPendiente) {
        setError("No hay compras con deuda pendiente para registrar un pago.");
        return;
      }
      abrirRegistroPago(compraPendiente);
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo cargar la deuda pendiente del proveedor."));
    }
  };

  const guardarCompra = async (event) => {
    event.preventDefault();
    const monto = Number(formCompra.monto);
    if (!formCompra.fecha || !formCompra.proveedorId || !Number.isFinite(monto) || monto <= 0) {
      setError("Completa fecha, proveedor y un monto mayor a cero.");
      return;
    }

    setGuardando(true);
    setError("");
    try {
      const datosCompra = { ...formCompra, proveedorId: Number(formCompra.proveedorId) };
      if (compraEditando) {
        await proveedorComprasAPI.actualizarCompra(compraEditando.id, datosCompra);
      } else {
        await proveedorComprasAPI.crearCompra(datosCompra, claveCompra.current);
      }
      setModalCompra(false);
      setCompraEditando(null);
      claveCompra.current = nuevaClaveIdempotencia();
      await cargarTodo();
      await onMovimientoActualizado?.();
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo guardar la compra."));
    } finally {
      setGuardando(false);
    }
  };

  const eliminarCompra = async (compra) => {
    if (!window.confirm(`¿Eliminar la compra del ${compra.fecha} por ${moneda(compra.monto)}? Esta acción no se puede deshacer.`)) return;
    setGuardando(true);
    setError("");
    try {
      await proveedorComprasAPI.eliminarCompra(compra.id);
      await cargarTodo();
      await onMovimientoActualizado?.();
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo eliminar la compra."));
    } finally {
      setGuardando(false);
    }
  };

  const abrirRegistroPago = (compra) => {
    setError("");
    setCompraSeleccionada(compra);
    setPagoEditando(null);
    setTransferenciasPeriodo({ total: "0.00", cantidad: 0 });
    setErrorTransferencias("");
    setFormPago({
      fecha_pago: fechaLocal(),
      transferencia_desde: "",
      transferencia_hasta: "",
      transferencia: "",
      efectivo: "",
      observaciones: "",
    });
    clavePago.current = nuevaClaveIdempotencia();
  };

  const abrirEditarPago = async (pago) => {
    setError("");
    setErrorTransferencias("");
    try {
      const { data: compra } = await proveedorComprasAPI.getCompra(pago.compraId);
      setCompraSeleccionada(compra);
      setPagoEditando(pago);
      setTransferenciasPeriodo({ total: String(pago.transferencia || "0.00"), cantidad: 0 });
      setFormPago({
        fecha_pago: pago.fecha_pago,
        transferencia_desde: pago.transferencia_desde || "",
        transferencia_hasta: pago.transferencia_hasta || "",
        transferencia: String(pago.transferencia || "0.00"),
        efectivo: String(pago.efectivo || "0.00"),
        observaciones: pago.observaciones || "",
      });
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo cargar el pago para editarlo."));
    }
  };

  useEffect(() => {
    if (!compraSeleccionada || !formPago.transferencia_desde || !formPago.transferencia_hasta) {
      setCargandoTransferencias(false);
      setTransferenciasPeriodo({ total: "0.00", cantidad: 0 });
      setErrorTransferencias("");
      setFormPago((actual) => (
        actual.transferencia_desde || actual.transferencia_hasta
          ? { ...actual, transferencia: "" }
          : actual
      ));
      return;
    }
    if (formPago.transferencia_desde > formPago.transferencia_hasta) {
      setCargandoTransferencias(false);
      setTransferenciasPeriodo({ total: "0.00", cantidad: 0 });
      setErrorTransferencias("La fecha desde no puede ser posterior a la fecha hasta.");
      return;
    }

    let vigente = true;
    setCargandoTransferencias(true);
    setErrorTransferencias("");
    proveedorComprasAPI.getTransferencias({
      proveedorId: compraSeleccionada.proveedorId,
      desde: formPago.transferencia_desde,
      hasta: formPago.transferencia_hasta,
      ...(pagoEditando?.id ? { ignorarPagoId: pagoEditando.id } : {}),
    }).then(({ data }) => {
      if (!vigente) return;
      setTransferenciasPeriodo(data);
      setFormPago((actual) => ({ ...actual, transferencia: data.total }));
    }).catch((requestError) => {
      if (!vigente) return;
      setTransferenciasPeriodo({ total: "0.00", cantidad: 0 });
      setErrorTransferencias(mensajeError(requestError, "No se pudieron sumar las transferencias del período."));
    }).finally(() => {
      if (vigente) setCargandoTransferencias(false);
    });

    return () => { vigente = false; };
  }, [compraSeleccionada?.id, pagoEditando?.id, formPago.transferencia_desde, formPago.transferencia_hasta]);

  const pagosQueSeMantienen = (compraSeleccionada?.pagos || [])
    .filter((pago) => !pagoEditando || Number(pago.id) !== Number(pagoEditando.id));
  const saldoDisponibleParaPago = pagoEditando
    ? Math.max((leerCentavos(compraSeleccionada?.monto) ?? 0) - pagosQueSeMantienen.reduce((total, pago) => total + (leerCentavos(pago.total) ?? 0), 0), 0)
    : leerCentavos(compraSeleccionada?.saldo_pendiente) ?? 0;
  const restanteCentavos = saldoDisponibleParaPago;
  const proveedorDeudaSeleccionado = compraSeleccionada?.proveedorId || proveedorIdFiltro;
  const deudaProveedorCentavos = comprasPendientes
    .filter((compra) => !proveedorDeudaSeleccionado || Number(compra.proveedorId) === Number(proveedorDeudaSeleccionado))
    .reduce((total, compra) => total + (leerCentavos(compra.saldo_pendiente) ?? 0), 0);
  const transferenciaCentavos = leerCentavos(formPago.transferencia);
  const efectivoCentavos = leerCentavos(formPago.efectivo);
  const totalPagoCentavos = transferenciaCentavos !== null && efectivoCentavos !== null
    ? transferenciaCentavos + efectivoCentavos
    : null;
  const rangoTransferenciaIncompleto = Boolean(
    (formPago.transferencia_desde || formPago.transferencia_hasta)
    && (!formPago.transferencia_desde || !formPago.transferencia_hasta),
  );
  const saldoFinalCentavos = totalPagoCentavos === null
    ? restanteCentavos
    : Math.max(restanteCentavos - totalPagoCentavos, 0);
  const pagoValido = Boolean(
    compraSeleccionada
    && formPago.fecha_pago
    && transferenciaCentavos !== null
    && efectivoCentavos !== null
    && !rangoTransferenciaIncompleto
    && !cargandoTransferencias
    && !errorTransferencias
    && totalPagoCentavos > 0
    && totalPagoCentavos <= restanteCentavos,
  );

  const guardarPago = async (event) => {
    event.preventDefault();
    if (!pagoValido) {
      setError(totalPagoCentavos !== null && totalPagoCentavos > restanteCentavos
        ? "El pago supera el saldo pendiente."
        : "Ingresa un importe válido mayor a cero.");
      return;
    }

    setGuardando(true);
    setError("");
    try {
      const datosPago = {
          ...formPago,
          transferencia: desdeCentavos(transferenciaCentavos),
          efectivo: desdeCentavos(efectivoCentavos),
          transferencia_desde: formPago.transferencia_desde || null,
          transferencia_hasta: formPago.transferencia_hasta || null,
      };
      if (pagoEditando) {
        await proveedorComprasAPI.actualizarPago(compraSeleccionada.id, pagoEditando.id, datosPago);
      } else {
        await proveedorComprasAPI.registrarPago(compraSeleccionada.id, datosPago, clavePago.current);
      }
      setCompraSeleccionada(null);
      setPagoEditando(null);
      clavePago.current = nuevaClaveIdempotencia();
      await cargarTodo();
      await onMovimientoActualizado?.();
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo registrar el pago."));
    } finally {
      setGuardando(false);
    }
  };

  const eliminarPago = async (pago) => {
    if (!window.confirm(`¿Eliminar el pago del ${pago.fecha_pago} por ${moneda(pago.total)}? El saldo de los pagos posteriores se recalculará.`)) return;
    setGuardando(true);
    setError("");
    try {
      await proveedorComprasAPI.eliminarPago(pago.compraId, pago.id);
      await cargarTodo();
      await onMovimientoActualizado?.();
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo eliminar el pago."));
    } finally {
      setGuardando(false);
    }
  };

  const abrirDetalle = async (compra) => {
    setError("");
    try {
      const response = await proveedorComprasAPI.getCompra(compra.id);
      setDetalleCompra(response.data);
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo cargar el detalle de la compra."));
    }
  };

  const abrirCompraDesdePago = async (compraId) => {
    try {
      const response = await proveedorComprasAPI.getCompra(compraId);
      setDetalleCompra(response.data);
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo cargar el detalle de la compra."));
    }
  };

  return (
    <section className="proveedor-compras-section card shadow-sm border-0" aria-label={`Movimientos de ${proveedorNombre || "proveedor"}`}>
      <div className="page-header proveedor-compras-header">
        <div>
          <span className="text-uppercase small fw-semibold text-primary">Movimientos de proveedor</span>
          <h2>{proveedorNombre || (pestana === "compras" ? "Historial de compras" : "Historial de pagos")}</h2>
          <p className="subtitle">{proveedorNombre || "Consulta los movimientos de todos los proveedores."}</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          {pestana === "compras" && <button type="button" className="btn btn-primary" onClick={abrirNuevaCompra}>+ Nueva compra</button>}
          {pestana === "pagos" && <button type="button" className="btn btn-success" onClick={abrirPagoPendiente}>+ Registrar pago</button>}
          <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Cerrar historial</button>
        </div>
      </div>

      {error && <div className="alert alert-danger py-2" role="alert">{error}</div>}

      {pestana === "compras" && !proveedorId && !filtros.proveedorId && (
        <div className="stats-grid proveedor-compras-summary">
          <article className="stat-card card border-primary">
            <h3>{moneda(resumen.total_compras)}</h3>
            <p>Total global de compras</p>
          </article>
          <article className="stat-card stat-entregado card border-success">
            <h3>{moneda(resumen.total_pagado)}</h3>
            <p>Total global pagado</p>
          </article>
          <article className="stat-card stat-pendiente card border-warning">
            <h3>{moneda(resumen.total_pendiente)}</h3>
            <p>Total global pendiente</p>
          </article>
        </div>
      )}

      <div className="proveedor-compras-tabs nav nav-tabs" role="tablist" aria-label="Historial de proveedores">
        <button type="button" role="tab" aria-selected={pestana === "compras"} className={`nav-link ${pestana === "compras" ? "active" : ""}`} onClick={() => setPestana("compras")}>
          Historial de compras
        </button>
        <button type="button" role="tab" aria-selected={pestana === "pagos"} className={`nav-link ${pestana === "pagos" ? "active" : ""}`} onClick={() => setPestana("pagos")}>
          Historial de pagos
        </button>
      </div>

      <div className="filters proveedor-compras-filters">
        <div className="form-group">
          <label className="form-label">Proveedor</label>
          {proveedorId ? (
            <div className="form-control bg-light">{proveedorNombre || proveedores.find((proveedor) => String(proveedor.id) === String(proveedorId))?.nombre || "Proveedor seleccionado"}</div>
          ) : (
            <select className="form-select" value={filtros.proveedorId} onChange={(event) => setFiltros({ ...filtros, proveedorId: event.target.value })}>
              <option value="">Todos los proveedores</option>
              {proveedores.map((proveedor) => <option value={proveedor.id} key={proveedor.id}>{proveedor.nombre}</option>)}
            </select>
          )}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="proveedor-compra-desde">Desde</label>
          <input className="form-control" id="proveedor-compra-desde" type="date" value={filtros.desde} onChange={(event) => setFiltros({ ...filtros, desde: event.target.value })} />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="proveedor-compra-hasta">Hasta</label>
          <input className="form-control" id="proveedor-compra-hasta" type="date" value={filtros.hasta} onChange={(event) => setFiltros({ ...filtros, hasta: event.target.value })} />
        </div>
        {pestana === "compras" && (
          <div className="form-group">
            <label className="form-label" htmlFor="proveedor-compra-estado">Estado</label>
            <select className="form-select" id="proveedor-compra-estado" value={filtros.estado} onChange={(event) => setFiltros({ ...filtros, estado: event.target.value })}>
              <option value="">Todos los estados</option>
              <option value="pendiente">Pendiente</option>
              <option value="parcial">Parcial</option>
              <option value="pagado">Pagado</option>
            </select>
          </div>
        )}
      </div>

      {cargando ? (
        <div className="loading">Cargando compras y pagos...</div>
      ) : pestana === "compras" ? (
        <div className="table-container proveedor-compras-table-wrap">
          <table className="table table-hover align-middle proveedor-compras-table mb-0">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Proveedor</th>
                <th>Compra</th>
                <th>Pagado</th>
                <th>Saldo pendiente</th>
                <th>Estado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {compras.map((compra) => (
                <tr key={compra.id}>
                  <td data-label="Fecha">{compra.fecha}</td>
                  <td data-label="Proveedor">{compra.proveedor?.nombre || "-"}</td>
                  <td data-label="Compra">{moneda(compra.monto)}</td>
                  <td data-label="Pagado">{moneda(compra.monto_pagado)}</td>
                  <td data-label="Saldo pendiente"><strong>{moneda(compra.saldo_pendiente)}</strong></td>
                  <td data-label="Estado"><span className={`proveedor-compra-status proveedor-compra-status-${compra.estado}`}>{estadoLabel(compra.estado)}</span></td>
                  <td data-label="Acciones">
                    <div className="proveedor-compra-actions">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary"
                        disabled={Number(compra.monto_pagado) > 0}
                        title={Number(compra.monto_pagado) > 0 ? "No se puede editar una compra con pagos registrados" : "Editar compra"}
                        onClick={() => abrirEditarCompra(compra)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-danger"
                        disabled={Number(compra.monto_pagado) > 0}
                        title={Number(compra.monto_pagado) > 0 ? "No se puede eliminar una compra con pagos registrados" : "Eliminar compra"}
                        onClick={() => eliminarCompra(compra)}
                      >
                        Eliminar
                      </button>
                      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => abrirDetalle(compra)}>Detalle</button>
                      {compra.estado !== "pagado" && <button type="button" className="btn btn-sm btn-primary" onClick={() => abrirRegistroPago(compra)}>Registrar pago</button>}
                    </div>
                  </td>
                </tr>
              ))}
              {compras.length === 0 && <tr><td className="proveedor-compras-empty" colSpan="7">No hay compras que coincidan con los filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="table-container proveedor-compras-table-wrap">
          <table className="table table-hover align-middle proveedor-compras-table mb-0">
            <thead>
              <tr>
                <th>Fecha del pago</th>
                <th>Proveedor</th>
                <th>Compra relacionada</th>
                <th>Transferencia</th>
                <th>Efectivo</th>
                <th>Total abonado</th>
                <th>Saldo restante</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {pagos.map((pago) => (
                <tr key={pago.id}>
                  <td data-label="Fecha del pago">{pago.fecha_pago}</td>
                  <td data-label="Proveedor">{pago.compra?.proveedor?.nombre || "-"}</td>
                  <td data-label="Compra relacionada">{pago.compra?.fecha} · {moneda(pago.compra?.monto)}</td>
                  <td data-label="Transferencia">{moneda(pago.transferencia)}</td>
                  <td data-label="Efectivo">{moneda(pago.efectivo)}</td>
                  <td data-label="Total abonado">{moneda(pago.total)}</td>
                  <td data-label="Saldo restante">{moneda(pago.saldo_restante)}</td>
                  <td data-label="Acciones">
                    <div className="proveedor-compra-actions">
                      <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => abrirEditarPago(pago)}>Editar</button>
                      <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => eliminarPago(pago)}>Eliminar</button>
                      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => abrirCompraDesdePago(pago.compraId)}>Ver compra</button>
                    </div>
                  </td>
                </tr>
              ))}
              {pagos.length === 0 && <tr><td className="proveedor-compras-empty" colSpan="8">No hay pagos que coincidan con los filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {modalCompra && (
        <div className="modal-overlay" onClick={() => !guardando && setModalCompra(false)}>
          <form className="modal-card proveedor-compra-modal" onSubmit={guardarCompra} onClick={(event) => event.stopPropagation()}>
            <h3>{compraEditando ? "Editar compra" : "Nueva compra"}</h3>
            <p className="subtitle">{compraEditando ? "Actualiza los datos de la compra sin alterar su historial." : "Registra la compra y su saldo pendiente."}</p>
            <div className="form-group">
              <label className="form-label" htmlFor="nueva-compra-fecha">Fecha de compra</label>
              <input className="form-control" id="nueva-compra-fecha" type="date" value={formCompra.fecha} onChange={(event) => setFormCompra({ ...formCompra, fecha: event.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="nueva-compra-proveedor">Proveedor</label>
              <select className="form-select" id="nueva-compra-proveedor" value={formCompra.proveedorId} onChange={(event) => setFormCompra({ ...formCompra, proveedorId: event.target.value })} required>
                <option value="">Seleccionar proveedor...</option>
                {proveedores.map((proveedor) => <option value={proveedor.id} key={proveedor.id}>{proveedor.nombre}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="nueva-compra-monto">Monto de compra ($)</label>
              <input className="form-control" id="nueva-compra-monto" type="number" min="0.01" step="0.01" value={formCompra.monto} onChange={(event) => setFormCompra({ ...formCompra, monto: event.target.value })} required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="nueva-compra-observaciones">Observaciones (opcional)</label>
              <textarea className="form-control" id="nueva-compra-observaciones" rows="3" maxLength="2000" value={formCompra.observaciones} onChange={(event) => setFormCompra({ ...formCompra, observaciones: event.target.value })} />
            </div>
            {error && <div className="error-msg" role="alert">{error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-outline-secondary" onClick={() => setModalCompra(false)} disabled={guardando}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={guardando}>{guardando ? "Guardando..." : compraEditando ? "Guardar cambios" : "Guardar compra"}</button>
            </div>
          </form>
        </div>
      )}

      {compraSeleccionada && (
        <div className="modal-overlay" onClick={() => !guardando && setCompraSeleccionada(null)}>
          <form className="modal-card proveedor-compra-modal" onSubmit={guardarPago} onClick={(event) => event.stopPropagation()}>
            <h3>{pagoEditando ? "Editar pago" : "Registrar pago"}</h3>
            <div className="proveedor-pago-info">
              <p><span>Proveedor</span><strong>{compraSeleccionada.proveedor?.nombre || "-"}</strong></p>
              <p><span>Fecha de compra</span><strong>{compraSeleccionada.fecha}</strong></p>
              <p><span>Deuda total de este proveedor</span><strong>{moneda(desdeCentavos(deudaProveedorCentavos))}</strong></p>
              <p><span>{pagoEditando ? "Saldo disponible para el pago" : "Monto de la deuda de esta compra"}</span><strong>{moneda(desdeCentavos(restanteCentavos))}</strong></p>
            </div>
            {comprasPendientes.length > 1 && (
              <div className="form-group">
                <label className="form-label" htmlFor="pago-compra-seleccion">Compra a cancelar</label>
                <select
                  className="form-select"
                  id="pago-compra-seleccion"
                  value={compraSeleccionada.id}
                  onChange={(event) => {
                    const compra = comprasPendientes.find((item) => String(item.id) === event.target.value);
                    if (compra) abrirRegistroPago(compra);
                  }}
                >
                  {comprasPendientes.map((compra) => (
                    <option value={compra.id} key={compra.id}>
                      {compra.proveedor?.nombre ? `${compra.proveedor.nombre} · ` : ""}{compra.fecha} · deuda {moneda(compra.saldo_pendiente)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-group">
              <label className="form-label" htmlFor="pago-compra-fecha">Fecha del pago</label>
              <input className="form-control" id="pago-compra-fecha" type="date" value={formPago.fecha_pago} onChange={(event) => setFormPago({ ...formPago, fecha_pago: event.target.value })} required />
            </div>
            <p className="small text-muted mb-2">Elegí el período para sumar las transferencias pendientes de este proveedor.</p>
            <div className="form-row row g-3">
              <div className="form-group">
                <label className="form-label" htmlFor="pago-compra-transferencia-desde">Transferencias desde</label>
                <input className="form-control" id="pago-compra-transferencia-desde" type="date" value={formPago.transferencia_desde} onChange={(event) => setFormPago({ ...formPago, transferencia_desde: event.target.value })} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="pago-compra-transferencia-hasta">Transferencias hasta</label>
                <input className="form-control" id="pago-compra-transferencia-hasta" type="date" value={formPago.transferencia_hasta} onChange={(event) => setFormPago({ ...formPago, transferencia_hasta: event.target.value })} />
              </div>
            </div>
            <div className="proveedor-transferencias-resumen">
              <span>Transferencias sumadas{transferenciasPeriodo.cantidad ? ` (${transferenciasPeriodo.cantidad})` : ""}</span>
              <strong>{cargandoTransferencias ? "Calculando…" : moneda(transferenciasPeriodo.total)}</strong>
            </div>
            {errorTransferencias && <div className="alert alert-danger py-2" role="alert">{errorTransferencias}</div>}
            <div className="form-row row g-3">
              <div className="form-group">
                <label className="form-label" htmlFor="pago-compra-transferencia">Transferencia ($)</label>
                <input
                  className="form-control"
                  id="pago-compra-transferencia"
                  type="number"
                  min="0"
                  step="0.01"
                  value={formPago.transferencia}
                  readOnly={Boolean(formPago.transferencia_desde || formPago.transferencia_hasta)}
                  onChange={(event) => setFormPago({ ...formPago, transferencia: event.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="pago-compra-efectivo">Envío de efectivo ($)</label>
                <input className="form-control" id="pago-compra-efectivo" type="number" min="0" step="0.01" value={formPago.efectivo} onChange={(event) => setFormPago({ ...formPago, efectivo: event.target.value })} />
              </div>
            </div>
            <div className="proveedor-pago-saldo-final">
              <span>Saldo final / resto</span>
              <strong>{moneda(desdeCentavos(saldoFinalCentavos))}</strong>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="pago-compra-observaciones">Observaciones (opcional)</label>
              <textarea className="form-control" id="pago-compra-observaciones" rows="2" maxLength="2000" value={formPago.observaciones} onChange={(event) => setFormPago({ ...formPago, observaciones: event.target.value })} />
            </div>
            {error && <div className="error-msg" role="alert">{error}</div>}
            {totalPagoCentavos !== null && totalPagoCentavos > restanteCentavos && <p className="proveedor-pago-error">El total del pago no puede superar el saldo pendiente.</p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-outline-secondary" onClick={() => setCompraSeleccionada(null)} disabled={guardando}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={guardando || !pagoValido}>{guardando ? "Guardando..." : pagoEditando ? "Guardar cambios" : "Confirmar pago"}</button>
            </div>
          </form>
        </div>
      )}

      {detalleCompra && (
        <div className="modal-overlay" onClick={() => setDetalleCompra(null)}>
          <div className="modal-card modal-wide proveedor-compra-detalle-modal" onClick={(event) => event.stopPropagation()}>
            <h3>Detalle de compra</h3>
            <div className="proveedor-pago-info">
              <p><span>Proveedor</span><strong>{detalleCompra.proveedor?.nombre || "-"}</strong></p>
              <p><span>Fecha</span><strong>{detalleCompra.fecha}</strong></p>
              <p><span>Monto original</span><strong>{moneda(detalleCompra.monto)}</strong></p>
              <p><span>Pagado</span><strong>{moneda(detalleCompra.monto_pagado)}</strong></p>
              <p><span>Saldo pendiente</span><strong>{moneda(detalleCompra.saldo_pendiente)}</strong></p>
              <p><span>Estado</span><strong>{estadoLabel(detalleCompra.estado)}</strong></p>
            </div>
            {detalleCompra.observaciones && <p className="proveedor-compra-observacion"><strong>Observaciones:</strong> {detalleCompra.observaciones}</p>}
            <h4>Historial de pagos</h4>
            <div className="table-container proveedor-compras-table-wrap">
              <table className="proveedor-compras-table">
                <thead><tr><th>Fecha</th><th>Transferencia</th><th>Efectivo</th><th>Total</th><th>Saldo restante</th><th>Registrado por</th></tr></thead>
                <tbody>
                  {(detalleCompra.pagos || []).map((pago) => (
                    <tr key={pago.id}>
                      <td>{pago.fecha_pago}</td>
                      <td>{moneda(pago.transferencia)}</td>
                      <td>{moneda(pago.efectivo)}</td>
                      <td>{moneda(pago.total)}</td>
                      <td>{moneda(pago.saldo_restante)}</td>
                      <td>{pago.registrado_por?.nombre || "-"}</td>
                    </tr>
                  ))}
                  {(detalleCompra.pagos || []).length === 0 && <tr><td colSpan="6" className="proveedor-compras-empty">Todavía no hay pagos registrados.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="modal-actions">
              {detalleCompra.estado !== "pagado" && <button type="button" className="btn btn-primary" onClick={() => { setDetalleCompra(null); abrirRegistroPago(detalleCompra); }}>Registrar pago</button>}
              <button type="button" className="btn btn-outline-secondary" onClick={() => setDetalleCompra(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

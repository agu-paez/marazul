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

export default function ProveedoresCompras() {
  const [proveedores, setProveedores] = useState([]);
  const [resumen, setResumen] = useState({ total_compras: 0, total_pagado: 0, total_pendiente: 0 });
  const [compras, setCompras] = useState([]);
  const [pagos, setPagos] = useState([]);
  const [pestana, setPestana] = useState("compras");
  const [filtros, setFiltros] = useState({ proveedorId: "", desde: "", hasta: "", estado: "" });
  const [modalCompra, setModalCompra] = useState(false);
  const [compraSeleccionada, setCompraSeleccionada] = useState(null);
  const [detalleCompra, setDetalleCompra] = useState(null);
  const [formCompra, setFormCompra] = useState({ fecha: fechaLocal(), proveedorId: "", monto: "", observaciones: "" });
  const [formPago, setFormPago] = useState({ fecha_pago: fechaLocal(), transferencia: "", efectivo: "", observaciones: "" });
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const claveCompra = useRef(nuevaClaveIdempotencia());
  const clavePago = useRef(nuevaClaveIdempotencia());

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
  };

  const cargarPagos = async (filtrosActuales = filtros) => {
    const params = Object.fromEntries(
      Object.entries(filtrosActuales)
        .filter(([key, value]) => key !== "estado" && value),
    );
    const response = await proveedorComprasAPI.getPagos(params);
    setPagos(response.data);
  };

  const cargarTodo = async (filtrosActuales = filtros) => {
    setCargando(true);
    setError("");
    try {
      await Promise.all([cargarProveedores(), cargarResumen(), cargarCompras(filtrosActuales), cargarPagos(filtrosActuales)]);
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudieron cargar las compras de proveedores."));
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargarTodo();
  }, []);

  useEffect(() => {
    if (cargando) return;
    cargarCompras().catch((requestError) => setError(mensajeError(requestError, "No se pudo filtrar el historial.")));
    cargarPagos().catch((requestError) => setError(mensajeError(requestError, "No se pudo filtrar el historial de pagos.")));
  }, [filtros]);

  const abrirNuevaCompra = () => {
    setError("");
    setFormCompra({ fecha: fechaLocal(), proveedorId: "", monto: "", observaciones: "" });
    claveCompra.current = nuevaClaveIdempotencia();
    setModalCompra(true);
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
      await proveedorComprasAPI.crearCompra({
        ...formCompra,
        proveedorId: Number(formCompra.proveedorId),
      }, claveCompra.current);
      setModalCompra(false);
      claveCompra.current = nuevaClaveIdempotencia();
      await cargarTodo();
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo guardar la compra."));
    } finally {
      setGuardando(false);
    }
  };

  const abrirRegistroPago = (compra) => {
    setError("");
    setCompraSeleccionada(compra);
    setFormPago({ fecha_pago: fechaLocal(), transferencia: "", efectivo: "", observaciones: "" });
    clavePago.current = nuevaClaveIdempotencia();
  };

  const restanteCentavos = leerCentavos(compraSeleccionada?.saldo_pendiente) ?? 0;
  const transferenciaCentavos = leerCentavos(formPago.transferencia);
  const efectivoCentavos = leerCentavos(formPago.efectivo);
  const totalPagoCentavos = transferenciaCentavos !== null && efectivoCentavos !== null
    ? transferenciaCentavos + efectivoCentavos
    : null;
  const saldoFinalCentavos = totalPagoCentavos === null
    ? restanteCentavos
    : Math.max(restanteCentavos - totalPagoCentavos, 0);
  const pagoValido = Boolean(
    compraSeleccionada
    && formPago.fecha_pago
    && transferenciaCentavos !== null
    && efectivoCentavos !== null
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
      await proveedorComprasAPI.registrarPago(compraSeleccionada.id, {
        ...formPago,
        transferencia: desdeCentavos(transferenciaCentavos),
        efectivo: desdeCentavos(efectivoCentavos),
      }, clavePago.current);
      setCompraSeleccionada(null);
      clavePago.current = nuevaClaveIdempotencia();
      await cargarTodo();
    } catch (requestError) {
      setError(mensajeError(requestError, "No se pudo registrar el pago."));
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
    <section className="proveedor-compras-section">
      <div className="page-header proveedor-compras-header">
        <div>
          <h2>Compras y pagos</h2>
          <p className="subtitle">Control de compras, pagos y saldos pendientes de proveedores.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={abrirNuevaCompra}>
          + Nueva compra
        </button>
      </div>

      {error && <div className="error-msg" role="alert">{error}</div>}

      <div className="stats-grid proveedor-compras-summary">
        <article className="stat-card">
          <h3>{moneda(resumen.total_compras)}</h3>
          <p>Total de compras</p>
        </article>
        <article className="stat-card stat-entregado">
          <h3>{moneda(resumen.total_pagado)}</h3>
          <p>Total pagado</p>
        </article>
        <article className="stat-card stat-pendiente">
          <h3>{moneda(resumen.total_pendiente)}</h3>
          <p>Total pendiente</p>
        </article>
      </div>

      <div className="proveedor-compras-tabs" role="tablist" aria-label="Historial de proveedores">
        <button type="button" role="tab" aria-selected={pestana === "compras"} className={pestana === "compras" ? "active" : ""} onClick={() => setPestana("compras")}>
          Historial de compras
        </button>
        <button type="button" role="tab" aria-selected={pestana === "pagos"} className={pestana === "pagos" ? "active" : ""} onClick={() => setPestana("pagos")}>
          Historial de pagos
        </button>
      </div>

      <div className="filters proveedor-compras-filters">
        <div className="form-group">
          <label htmlFor="proveedor-compra-filtro">Proveedor</label>
          <select id="proveedor-compra-filtro" value={filtros.proveedorId} onChange={(event) => setFiltros({ ...filtros, proveedorId: event.target.value })}>
            <option value="">Todos los proveedores</option>
            {proveedores.map((proveedor) => <option value={proveedor.id} key={proveedor.id}>{proveedor.nombre}</option>)}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="proveedor-compra-desde">Desde</label>
          <input id="proveedor-compra-desde" type="date" value={filtros.desde} onChange={(event) => setFiltros({ ...filtros, desde: event.target.value })} />
        </div>
        <div className="form-group">
          <label htmlFor="proveedor-compra-hasta">Hasta</label>
          <input id="proveedor-compra-hasta" type="date" value={filtros.hasta} onChange={(event) => setFiltros({ ...filtros, hasta: event.target.value })} />
        </div>
        {pestana === "compras" && (
          <div className="form-group">
            <label htmlFor="proveedor-compra-estado">Estado</label>
            <select id="proveedor-compra-estado" value={filtros.estado} onChange={(event) => setFiltros({ ...filtros, estado: event.target.value })}>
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
          <table className="proveedor-compras-table">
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
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => abrirDetalle(compra)}>Detalle</button>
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
          <table className="proveedor-compras-table">
            <thead>
              <tr>
                <th>Fecha del pago</th>
                <th>Proveedor</th>
                <th>Compra relacionada</th>
                <th>Transferencia</th>
                <th>Efectivo</th>
                <th>Total abonado</th>
                <th>Saldo restante</th>
                <th>Detalle</th>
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
                  <td data-label="Detalle"><button type="button" className="btn btn-sm btn-secondary" onClick={() => abrirCompraDesdePago(pago.compraId)}>Ver compra</button></td>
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
            <h3>Nueva compra</h3>
            <p className="subtitle">Registra la compra y su saldo pendiente.</p>
            <div className="form-group">
              <label htmlFor="nueva-compra-fecha">Fecha de compra</label>
              <input id="nueva-compra-fecha" type="date" value={formCompra.fecha} onChange={(event) => setFormCompra({ ...formCompra, fecha: event.target.value })} required />
            </div>
            <div className="form-group">
              <label htmlFor="nueva-compra-proveedor">Proveedor</label>
              <select id="nueva-compra-proveedor" value={formCompra.proveedorId} onChange={(event) => setFormCompra({ ...formCompra, proveedorId: event.target.value })} required>
                <option value="">Seleccionar proveedor...</option>
                {proveedores.map((proveedor) => <option value={proveedor.id} key={proveedor.id}>{proveedor.nombre}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="nueva-compra-monto">Monto de compra ($)</label>
              <input id="nueva-compra-monto" type="number" min="0.01" step="0.01" value={formCompra.monto} onChange={(event) => setFormCompra({ ...formCompra, monto: event.target.value })} required />
            </div>
            <div className="form-group">
              <label htmlFor="nueva-compra-observaciones">Observaciones (opcional)</label>
              <textarea id="nueva-compra-observaciones" rows="3" maxLength="2000" value={formCompra.observaciones} onChange={(event) => setFormCompra({ ...formCompra, observaciones: event.target.value })} />
            </div>
            {error && <div className="error-msg" role="alert">{error}</div>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setModalCompra(false)} disabled={guardando}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={guardando}>{guardando ? "Guardando..." : "Guardar compra"}</button>
            </div>
          </form>
        </div>
      )}

      {compraSeleccionada && (
        <div className="modal-overlay" onClick={() => !guardando && setCompraSeleccionada(null)}>
          <form className="modal-card proveedor-compra-modal" onSubmit={guardarPago} onClick={(event) => event.stopPropagation()}>
            <h3>Registrar pago</h3>
            <div className="proveedor-pago-info">
              <p><span>Proveedor</span><strong>{compraSeleccionada.proveedor?.nombre || "-"}</strong></p>
              <p><span>Fecha de compra</span><strong>{compraSeleccionada.fecha}</strong></p>
              <p><span>Monto original</span><strong>{moneda(compraSeleccionada.monto)}</strong></p>
              <p><span>Monto restante</span><strong>{moneda(desdeCentavos(restanteCentavos))}</strong></p>
            </div>
            <div className="form-group">
              <label htmlFor="pago-compra-fecha">Fecha del pago</label>
              <input id="pago-compra-fecha" type="date" value={formPago.fecha_pago} onChange={(event) => setFormPago({ ...formPago, fecha_pago: event.target.value })} required />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="pago-compra-transferencia">Transferencia ($)</label>
                <input id="pago-compra-transferencia" type="number" min="0" step="0.01" value={formPago.transferencia} onChange={(event) => setFormPago({ ...formPago, transferencia: event.target.value })} />
              </div>
              <div className="form-group">
                <label htmlFor="pago-compra-efectivo">Pago en efectivo ($)</label>
                <input id="pago-compra-efectivo" type="number" min="0" step="0.01" value={formPago.efectivo} onChange={(event) => setFormPago({ ...formPago, efectivo: event.target.value })} />
              </div>
            </div>
            <div className="proveedor-pago-saldo-final">
              <span>Saldo final</span>
              <strong>{moneda(desdeCentavos(saldoFinalCentavos))}</strong>
            </div>
            <div className="form-group">
              <label htmlFor="pago-compra-observaciones">Observaciones (opcional)</label>
              <textarea id="pago-compra-observaciones" rows="2" maxLength="2000" value={formPago.observaciones} onChange={(event) => setFormPago({ ...formPago, observaciones: event.target.value })} />
            </div>
            {error && <div className="error-msg" role="alert">{error}</div>}
            {totalPagoCentavos !== null && totalPagoCentavos > restanteCentavos && <p className="proveedor-pago-error">El total del pago no puede superar el saldo pendiente.</p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setCompraSeleccionada(null)} disabled={guardando}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={guardando || !pagoValido}>{guardando ? "Registrando..." : "Confirmar pago"}</button>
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
              <button type="button" className="btn btn-secondary" onClick={() => setDetalleCompra(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

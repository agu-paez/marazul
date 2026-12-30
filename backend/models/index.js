import User from "./User.js";
import Role from "./Role.js";
import Proveedor from "./Proveedor.js";
import Marca from "./Marca.js";
import Producto from "./Producto.js";
import Reparto from "./Reparto.js";
import RepartoItem from "./RepartoItem.js";
import SalidaCamion from "./SalidaCamion.js";
import SalidaCamionItem from "./SalidaCamionItem.js";
import CierreCaja from "./CierreCaja.js";
import Venta from "./Venta.js";
import VentaItem from "./VentaItem.js";
import VentaPago from "./VentaPago.js";
import Cliente from "./Cliente.js";
import ClientePago from "./ClientePago.js";
import Banco from "./Banco.js";
import Produccion from "./Produccion.js";
import GastoDia from "./GastoDia.js";
import ConteoVentasLocal from "./ConteoVentasLocal.js";
import PagoEmpleado from "./PagoEmpleado.js";
import ProveedorMovimiento from "./ProveedorMovimiento.js";
import Reintegro from "./Reintegro.js";
import SaldoAjuste from "./SaldoAjuste.js";
import OperacionIdempotente from "./OperacionIdempotente.js";
import CierreAjuste from "./CierreAjuste.js";
import Descuento from "./Descuento.js";
import ProductoDescuento from "./ProductoDescuento.js";
import Dispositivo from "./Dispositivo.js";
import HorarioCodigo from "./HorarioCodigo.js";
import Asistencia from "./Asistencia.js";
import HorarioConfiguracion from "./HorarioConfiguracion.js";
import FrancoSabado from "./FrancoSabado.js";
import DiaNoLaboralSemana from "./DiaNoLaboralSemana.js";
import Feriado from "./Feriado.js";
import ProveedorCompra from "./ProveedorCompra.js";
import ProveedorCompraPago from "./ProveedorCompraPago.js";

User.belongsTo(Role, { foreignKey: "roleId" });
Role.hasMany(User, { foreignKey: "roleId" });

Proveedor.hasMany(Marca, { foreignKey: "proveedorId" });
Marca.belongsTo(Proveedor, { foreignKey: "proveedorId" });

Marca.hasMany(Producto, { foreignKey: "marcaId" });
Producto.belongsTo(Marca, { foreignKey: "marcaId" });

Producto.belongsToMany(Descuento, { through: ProductoDescuento, foreignKey: "productoId", otherKey: "descuentoId", as: "Descuentos" });
Descuento.belongsToMany(Producto, { through: ProductoDescuento, foreignKey: "descuentoId", otherKey: "productoId", as: "Productos" });
ProductoDescuento.belongsTo(Producto, { foreignKey: "productoId" });
ProductoDescuento.belongsTo(Descuento, { foreignKey: "descuentoId" });

RepartoItem.belongsTo(Reparto, { foreignKey: "repartoId" });
Reparto.hasMany(RepartoItem, { foreignKey: "repartoId" });

RepartoItem.belongsTo(Producto, { foreignKey: "productoId" });
Producto.hasMany(RepartoItem, { foreignKey: "productoId" });

Reparto.belongsTo(User, { foreignKey: "userId", as: "creado_por" });
User.hasMany(Reparto, { foreignKey: "userId" });

SalidaCamionItem.belongsTo(SalidaCamion, { foreignKey: "salidaCamionId" });
SalidaCamion.hasMany(SalidaCamionItem, { foreignKey: "salidaCamionId" });

SalidaCamionItem.belongsTo(Producto, { foreignKey: "productoId" });
Producto.hasMany(SalidaCamionItem, { foreignKey: "productoId" });

SalidaCamion.belongsTo(User, { foreignKey: "asignadoRepartidorId", as: "repartidor_asignado" });
User.hasMany(SalidaCamion, { foreignKey: "asignadoRepartidorId" });

SalidaCamion.belongsTo(User, { foreignKey: "creadoPorId", as: "creado_por" });
User.hasMany(SalidaCamion, { foreignKey: "creadoPorId" });

SalidaCamion.belongsTo(User, { foreignKey: "autorizadoPorId", as: "autorizado_por" });
User.hasMany(SalidaCamion, { foreignKey: "autorizadoPorId" });

SalidaCamion.belongsTo(Cliente, { foreignKey: "clienteId", as: "cliente" });
Cliente.hasMany(SalidaCamion, { foreignKey: "clienteId" });

VentaItem.belongsTo(Venta, { foreignKey: "ventaId" });
Venta.hasMany(VentaItem, { foreignKey: "ventaId" });

VentaItem.belongsTo(Producto, { foreignKey: "productoId" });
Producto.hasMany(VentaItem, { foreignKey: "productoId" });

VentaPago.belongsTo(Venta, { foreignKey: "ventaId" });
Venta.hasMany(VentaPago, { foreignKey: "ventaId" });

Venta.belongsTo(User, { foreignKey: "usuarioId", as: "vendedor" });
User.hasMany(Venta, { foreignKey: "usuarioId" });
Venta.belongsTo(User, { foreignKey: "pago_modificado_por_id", as: "pago_modificado_por" });
User.hasMany(Venta, { foreignKey: "pago_modificado_por_id", as: "ventas_pago_modificado" });
Venta.belongsTo(User, { foreignKey: "productos_modificado_por_id", as: "productos_modificado_por" });
User.hasMany(Venta, { foreignKey: "productos_modificado_por_id", as: "ventas_productos_modificadas" });

Venta.belongsTo(Cliente, { foreignKey: "clienteId", as: "cliente" });
Cliente.hasMany(Venta, { foreignKey: "clienteId" });

Venta.belongsTo(SalidaCamion, { foreignKey: "salidaCamionId", as: "salida_camion" });
SalidaCamion.hasMany(Venta, { foreignKey: "salidaCamionId" });

ClientePago.belongsTo(Cliente, { foreignKey: "clienteId" });
Cliente.hasMany(ClientePago, { foreignKey: "clienteId" });
ClientePago.belongsTo(Proveedor, { foreignKey: "proveedorId" });
Proveedor.hasMany(ClientePago, { foreignKey: "proveedorId" });
ClientePago.belongsTo(User, { foreignKey: "registradoPorId", as: "registrado_por" });
User.hasMany(ClientePago, { foreignKey: "registradoPorId", as: "pagos_clientes_registrados" });
ClientePago.belongsTo(SalidaCamion, { foreignKey: "salidaCamionId", as: "salida_camion" });
SalidaCamion.hasMany(ClientePago, { foreignKey: "salidaCamionId", as: "pagos_deuda" });

Venta.belongsTo(Proveedor, { foreignKey: "proveedorId" });
Proveedor.hasMany(Venta, { foreignKey: "proveedorId" });

PagoEmpleado.belongsTo(User, { foreignKey: "userId", as: "empleado" });
User.hasMany(PagoEmpleado, { foreignKey: "userId", as: "pagos_empleado" });
PagoEmpleado.belongsTo(User, { foreignKey: "registradoPorId", as: "registrado_por" });

GastoDia.belongsTo(User, { foreignKey: "usuarioId", as: "registrado_por" });
User.hasMany(GastoDia, { foreignKey: "usuarioId", as: "gastos_dia" });

ConteoVentasLocal.belongsTo(User, { foreignKey: "usuarioId", as: "registrado_por" });
User.hasMany(ConteoVentasLocal, { foreignKey: "usuarioId", as: "conteos_ventas_local" });
ProveedorMovimiento.belongsTo(Proveedor, { foreignKey: "proveedorId", as: "proveedor" });
Proveedor.hasMany(ProveedorMovimiento, { foreignKey: "proveedorId", as: "movimientos" });

ProveedorCompra.belongsTo(Proveedor, { foreignKey: "proveedorId", as: "proveedor", onDelete: "RESTRICT" });
Proveedor.hasMany(ProveedorCompra, { foreignKey: "proveedorId", as: "compras", onDelete: "RESTRICT" });
ProveedorCompra.belongsTo(User, { foreignKey: "creadoPorId", as: "creado_por" });
User.hasMany(ProveedorCompra, { foreignKey: "creadoPorId", as: "compras_proveedor_creadas" });
ProveedorCompraPago.belongsTo(ProveedorCompra, { foreignKey: "compraId", as: "compra", onDelete: "RESTRICT" });
ProveedorCompra.hasMany(ProveedorCompraPago, { foreignKey: "compraId", as: "pagos", onDelete: "RESTRICT" });
ProveedorCompraPago.belongsTo(User, { foreignKey: "registradoPorId", as: "registrado_por" });
User.hasMany(ProveedorCompraPago, { foreignKey: "registradoPorId", as: "pagos_proveedor_registrados" });

Reintegro.belongsTo(Cliente, { foreignKey: "clienteId" });
Cliente.hasMany(Reintegro, { foreignKey: "clienteId" });
Reintegro.belongsTo(Producto, { foreignKey: "productoId" });
Producto.hasMany(Reintegro, { foreignKey: "productoId" });
Reintegro.belongsTo(User, { foreignKey: "registradoPorId", as: "registrado_por" });
User.hasMany(Reintegro, { foreignKey: "registradoPorId", as: "reintegros_registrados" });

SaldoAjuste.belongsTo(Cliente, { foreignKey: "clienteId" });
Cliente.hasMany(SaldoAjuste, { foreignKey: "clienteId" });
SaldoAjuste.belongsTo(Venta, { foreignKey: "ventaId" });
Venta.hasMany(SaldoAjuste, { foreignKey: "ventaId" });
SaldoAjuste.belongsTo(User, { foreignKey: "usuarioId", as: "usuario" });
User.hasMany(SaldoAjuste, { foreignKey: "usuarioId" });

SaldoAjuste.belongsTo(OperacionIdempotente, { foreignKey: "operacionId" });
OperacionIdempotente.hasMany(SaldoAjuste, { foreignKey: "operacionId" });

CierreAjuste.belongsTo(CierreCaja, { foreignKey: "cierreId" });
CierreCaja.hasMany(CierreAjuste, { foreignKey: "cierreId" });
CierreAjuste.belongsTo(Venta, { foreignKey: "ventaId" });
Venta.hasMany(CierreAjuste, { foreignKey: "ventaId" });

Asistencia.belongsTo(User, { foreignKey: "userId", as: "empleado" });
User.hasMany(Asistencia, { foreignKey: "userId", as: "asistencias" });
FrancoSabado.belongsTo(User, { foreignKey: "userId", as: "empleado" });
User.hasMany(FrancoSabado, { foreignKey: "userId", as: "francos_sabado" });

export { User, Role, Proveedor, Marca, Producto, Descuento, ProductoDescuento, Reparto, RepartoItem, SalidaCamion, SalidaCamionItem, CierreCaja, Venta, VentaItem, VentaPago, Cliente, ClientePago, Banco, Produccion, GastoDia, ConteoVentasLocal, PagoEmpleado, ProveedorMovimiento, ProveedorCompra, ProveedorCompraPago, Reintegro, SaldoAjuste, OperacionIdempotente, CierreAjuste, Dispositivo, HorarioCodigo, Asistencia, HorarioConfiguracion, FrancoSabado, DiaNoLaboralSemana, Feriado };

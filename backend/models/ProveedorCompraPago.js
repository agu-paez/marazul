import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

const ProveedorCompraPago = sequelize.define("ProveedorCompraPago", {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  compraId: { type: DataTypes.INTEGER, allowNull: false },
  fecha_pago: { type: DataTypes.DATEONLY, allowNull: false },
  transferencia_desde: { type: DataTypes.DATEONLY, allowNull: true },
  transferencia_hasta: { type: DataTypes.DATEONLY, allowNull: true },
  transferencia: { type: DataTypes.DECIMAL(13, 2), allowNull: false, defaultValue: 0 },
  efectivo: { type: DataTypes.DECIMAL(13, 2), allowNull: false, defaultValue: 0 },
  total: { type: DataTypes.DECIMAL(13, 2), allowNull: false },
  saldo_anterior: { type: DataTypes.DECIMAL(13, 2), allowNull: false },
  saldo_restante: { type: DataTypes.DECIMAL(13, 2), allowNull: false },
  observaciones: { type: DataTypes.TEXT, allowNull: true },
  registradoPorId: { type: DataTypes.INTEGER, allowNull: false },
}, {
  indexes: [
    { fields: ["compraId", "fecha_pago"] },
    { fields: ["fecha_pago"] },
  ],
});

export default ProveedorCompraPago;

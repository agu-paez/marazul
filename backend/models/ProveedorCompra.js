import { DataTypes } from "sequelize";
import sequelize from "../config/database.js";

const ProveedorCompra = sequelize.define("ProveedorCompra", {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  proveedorId: { type: DataTypes.INTEGER, allowNull: false },
  fecha: { type: DataTypes.DATEONLY, allowNull: false },
  monto: { type: DataTypes.DECIMAL(13, 2), allowNull: false, validate: { min: 0.01 } },
  observaciones: { type: DataTypes.TEXT, allowNull: true },
  creadoPorId: { type: DataTypes.INTEGER, allowNull: false },
}, {
  indexes: [
    { fields: ["proveedorId", "fecha"] },
    { fields: ["fecha"] },
  ],
});

export default ProveedorCompra;

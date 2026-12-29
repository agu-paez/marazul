import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { horariosAPI } from "../api";
import { useAuth } from "../context/AuthContext";

const esEmpleadoConRegistro = (role) => ["repartidor", "operador"].includes(role);

export default function HorarioIngresoGate({ children }) {
  const { user, logout, bienvenidaPendiente } = useAuth();
  const navegar = useNavigate();
  const [verificacion, setVerificacion] = useState({ userId: null, cargando: true, asistencia: null, error: "" });
  const [codigo, setCodigo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errorCodigo, setErrorCodigo] = useState("");

  useEffect(() => {
    if (bienvenidaPendiente || !esEmpleadoConRegistro(user?.role)) return;
    let vigente = true;
    horariosAPI.getMiAsistenciaHoy()
      .then(({ data }) => {
        if (vigente) setVerificacion({ userId: user.id, cargando: false, asistencia: data.asistencia, error: "" });
      })
      .catch((error) => {
        if (vigente) setVerificacion({ userId: user.id, cargando: false, asistencia: null, error: error.response?.data?.message || "No se pudo verificar el ingreso de hoy" });
      });
    return () => { vigente = false; };
  }, [bienvenidaPendiente, user?.id, user?.role]);

  if (bienvenidaPendiente) return children;
  if (!esEmpleadoConRegistro(user?.role)) return children;
  if (verificacion.userId !== user.id || verificacion.cargando) return <div className="loading">Verificando el ingreso de hoy...</div>;
  if (verificacion.asistencia && verificacion.asistencia.estado !== "ausente") return children;

  const enviarCodigo = async (event) => {
    event.preventDefault();
    setGuardando(true);
    setErrorCodigo("");
    try {
      const { data } = await horariosAPI.marcarIngreso(codigo);
      setVerificacion((prev) => ({ ...prev, asistencia: data.asistencia }));
    } catch (error) {
      setErrorCodigo(error.response?.data?.message || "No se pudo registrar el ingreso");
    } finally {
      setGuardando(false);
    }
  };

  if (verificacion.asistencia?.estado === "ausente") {
    return (
      <div className="login-container">
        <section className="login-card horario-ingreso-card">
          <h2>Ingreso cerrado</h2>
          <p className="subtitle">La caja de hoy ya se cerró y tu asistencia figura como falta. Comunícate con el administrador si necesitás corregirla.</p>
          <button
            className="btn btn-secondary btn-full"
            onClick={() => {
              logout();
              navegar("/", { replace: true });
            }}
          >
            Cerrar sesión
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="login-container">
      <section className="login-card horario-ingreso-card">
        <div className="login-header">
          <span className="horario-icono" aria-hidden="true">◷</span>
          <h1>Registrar ingreso</h1>
          <p>Hola, {user.nombre}. Ingresa el código diario que informó el administrador.</p>
        </div>
        {verificacion.error && <div className="error-msg">{verificacion.error}</div>}
        {errorCodigo && <div className="error-msg">{errorCodigo}</div>}
        <form onSubmit={enviarCodigo}>
          <div className="form-group">
            <label htmlFor="codigo-horario">Código del día</label>
            <input
              id="codigo-horario"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              pattern="[0-9]{6}"
              value={codigo}
              onChange={(event) => setCodigo(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="6 dígitos"
              required
            />
          </div>
          <button className="btn btn-primary btn-full" type="submit" disabled={guardando || codigo.length !== 6}>
            {guardando ? "Registrando..." : "Registrar ingreso"}
          </button>
        </form>
      </section>
    </div>
  );
}

import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import "./LoginPage.css";

export default function LoginPage() {
  const [nombre, setNombre] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { login: iniciarSesion, volverABienvenida } = useAuth();
  const navegar = useNavigate();

  const manejarVolverABienvenida = () => {
    volverABienvenida();
    navegar("/", { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);
    try {
      await iniciarSesion(nombre, password);
      navegar("/");
    } catch (err) {
      setError(err.response?.data?.message || "Error al iniciar sesión");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-container login-page">
      <div className="login-card login-page-card">
        <div className="login-header">
          <img src={`${import.meta.env.BASE_URL}logo-marazul.jpeg`} alt="Mar Azul" className="login-logo" />
          <span className="login-eyebrow">Portal de gestión</span>
          <h1>Mar Azul</h1>
          <p>Sistema de Reparto</p>
        </div>
        <form onSubmit={handleSubmit}>
          {error && <div className="error-msg" role="alert">{error}</div>}
          <div className="form-group">
            <label htmlFor="login-usuario">Usuario</label>
            <input
              id="login-usuario"
              type="text"
              autoComplete="username"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Nombre de usuario"
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="login-password">Contraseña</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </div>
          <button type="submit" className="btn btn-primary btn-full login-submit" disabled={submitting}>
            {submitting && <span className="login-spinner" aria-hidden="true" />}
            {submitting ? "Ingresando..." : "Iniciar Sesión"}
          </button>
        </form>
        <button
          type="button"
          className="btn btn-link login-home-button"
          onClick={manejarVolverABienvenida}
        >
          Inicio
        </button>
      </div>
    </div>
  );
}

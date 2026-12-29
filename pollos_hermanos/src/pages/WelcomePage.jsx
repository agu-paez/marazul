import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function WelcomePage() {
  const { user, iniciarApp } = useAuth();
  const navegar = useNavigate();

  const manejarInicio = () => {
    iniciarApp();
    navegar(user ? "/" : "/login", { replace: true });
  };

  return (
    <main className="container-fluid min-vh-100 d-flex align-items-center justify-content-center px-3 welcome-screen-marazul">
      <section className="card border-0 shadow-lg text-center p-4 p-md-5 welcome-card">
        <img
          className="rounded-circle mx-auto mb-4"
          style={{ width: "7rem", height: "7rem", objectFit: "cover" }}
          src={`${import.meta.env.BASE_URL}logo-marazul.jpeg`}
          alt="Mar Azul"
        />
        <p className="text-info-emphasis text-uppercase fw-semibold small mb-2">
          Sistema de reparto
        </p>
        <h1 className="display-5 fw-bold">Bienvenido a Mar Azul</h1>
        <p className="text-secondary my-4">
          Gestioná tu trabajo de forma simple y segura.
        </p>
        <button className="btn btn-primary btn-lg w-100" onClick={manejarInicio}>
          Iniciar
        </button>
      </section>
    </main>
  );
}

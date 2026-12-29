import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "./WelcomePage.css";

const WHATSAPP_PHONE = "";

const whatsappUrl = (message) => {
  const text = encodeURIComponent(message);
  return WHATSAPP_PHONE
    ? `https://wa.me/${WHATSAPP_PHONE}?text=${text}`
    : `https://wa.me/?text=${text}`;
};

const serviceAreas = [
  "Córdoba Capital",
  "Unquillo",
  "Mendiolaza",
  "Malvinas",
  "Carlos Paz",
  "Calera",
];

const localDetails = {
  name: "Dirección del local",
  address: "Completar dirección exacta",
  mapUrl: "",
};

const productCategories = [
  {
    id: "congelados",
    eyebrow: "Prácticos y deliciosos",
    title: "Productos congelados",
    description:
      "Tenemos una gran variedad de productos congelados, ideales para preparar comidas deliciosas de manera práctica y sencilla.",
    image:
      "https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=1200&q=85",
    imageAlt: "Porción dorada de bocaditos de pollo recién preparada",
    imageClass: "home-category-image-frozen",
    message: "Hola, quiero consultar por los productos congelados.",
  },
  {
    id: "pollos",
    eyebrow: "Para todos los días",
    title: "Pollos",
    description:
      "Encontrá nuestros productos de pollo, con diferentes opciones para tus comidas de todos los días.",
    image:
      "https://images.unsplash.com/photo-1587593810167-a84920ea0781?auto=format&fit=crop&w=1200&q=85",
    imageAlt: "Pollo asado servido en una mesa familiar",
    imageClass: "home-category-image-chicken",
    message: "Hola, quiero consultar por los productos de pollo.",
  },
];

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M4 10h11M10 5l5 5-5 5" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" />
      <circle cx="12" cy="10" r="2.2" />
    </svg>
  );
}

function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M20.2 11.7a8.2 8.2 0 0 1-12.1 7.2L3.8 20l1.2-4.1a8.2 8.2 0 1 1 15.2-4.2Z" />
      <path d="M9 8.4c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.7 1.7c.1.2.1.4 0 .5l-.5.7c-.2.2-.2.4 0 .6.4.7 1.1 1.4 1.8 1.8.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.6.8c.2.1.3.2.3.4 0 .3-.2 1.2-.7 1.6-.5.5-1.2.7-1.8.6-1.1-.2-2.5-.9-3.8-2.1-1-.9-1.8-2.1-2-3.2-.2-.9.2-1.7.8-2.4Z" />
    </svg>
  );
}

export default function WelcomePage() {
  const { user, iniciarApp } = useAuth();
  const navegar = useNavigate();
  const homeRef = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const revealItems = homeRef.current?.querySelectorAll("[data-reveal]");
    if (!revealItems?.length) return undefined;

    if (!("IntersectionObserver" in window)) {
      revealItems.forEach((item) => item.classList.add("is-visible"));
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries, currentObserver) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            currentObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14, rootMargin: "0px 0px -36px 0px" },
    );

    revealItems.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  const manejarAcceso = () => {
    setMenuOpen(false);
    iniciarApp();
    navegar(user ? "/" : "/login", { replace: true });
  };

  const cerrarMenu = () => setMenuOpen(false);

  return (
    <div className="welcome-home" ref={homeRef}>
      <header className="home-header">
        <div className="home-header-inner">
          <a className="home-brand" href="#inicio" onClick={cerrarMenu} aria-label="Mar Azul, inicio">
            <img
              src={`${import.meta.env.BASE_URL}logo-marazul.jpeg`}
              alt=""
              className="home-brand-logo"
            />
            <span className="home-brand-copy">
              <strong>Mar Azul</strong>
              <small>Frescos y congelados</small>
            </span>
          </a>

          <button
            className={`home-menu-toggle${menuOpen ? " is-open" : ""}`}
            type="button"
            aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={menuOpen}
            aria-controls="home-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span />
            <span />
            <span />
          </button>

          <nav
            className={`home-navigation${menuOpen ? " is-open" : ""}`}
            id="home-navigation"
            aria-label="Navegación principal"
          >
            <a href="#inicio" onClick={cerrarMenu}>Inicio</a>
            <a href="#productos" onClick={cerrarMenu}>Productos</a>
            <a href="#encontranos" onClick={cerrarMenu}>Encontranos</a>
            <button type="button" className="home-nav-access" onClick={manejarAcceso}>
              Acceso al sistema <ArrowIcon />
            </button>
          </nav>
        </div>
      </header>

      <main>
        <section className="home-hero" id="inicio">
          <div className="home-hero-inner">
            <div className="home-hero-copy">
              <span className="home-kicker home-hero-kicker">
                <span className="home-kicker-dot" />
                Frescos y congelados para tu mesa
              </span>
              <h1 className="home-hero-title">
                ¡Disfrutá lo mejor <span>en tu mesa!</span>
              </h1>
              <p className="home-hero-description">
                Encontrá los mejores productos para disfrutar en familia.
                Calidad y sabor para acompañar cada momento.
              </p>
              <div className="home-hero-actions">
                <a className="home-button home-button-primary" href="#productos">
                  Ver nuestros productos <ArrowIcon />
                </a>
                <a className="home-text-link" href="#encontranos">
                  Conocé nuestro local
                </a>
              </div>
              <div className="home-hero-note">
                <span className="home-note-mark" aria-hidden="true">✳</span>
                <span>Ideas ricas, simples y para compartir</span>
              </div>
            </div>

            <div className="home-hero-visual" aria-label="Productos para compartir en familia">
              <div className="home-hero-blob" />
              <div className="home-hero-photo-wrap">
                <img
                  className="home-hero-photo"
                  src="https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=1500&q=90"
                  alt="Pollo preparado para compartir en familia"
                  fetchPriority="high"
                />
              </div>
              <div className="home-hero-sticker" aria-hidden="true">
                <span>Rico</span>
                <strong>como<br />en casa</strong>
                <span className="home-sticker-star">✳</span>
              </div>
              <img
                className="home-promo-flyer"
                src={`${import.meta.env.BASE_URL}precios.jpeg`}
                alt="Flyer de Mar Azul: alimentos frescos y congelados"
              />
              <span className="home-hero-spark home-spark-one" aria-hidden="true">✳</span>
              <span className="home-hero-spark home-spark-two" aria-hidden="true">✦</span>
            </div>
          </div>
          <a className="home-scroll-cue" href="#productos" aria-label="Desplazarse a productos">
            <span />
          </a>
        </section>

        <section className="home-products section-wrap" id="productos">
          <div className="home-section-heading" data-reveal>
            <span className="home-kicker">Elegí tus favoritos</span>
            <h2>Todo lo que necesitás, <span>en un solo lugar.</span></h2>
            <p>Opciones ricas y prácticas para compartir en cada comida.</p>
          </div>

          <div className="home-category-grid">
            {productCategories.map((category, index) => (
              <article
                className={`home-category-card${index === 1 ? " home-category-card-reverse" : ""}`}
                id={`categoria-${category.id}`}
                data-reveal
                key={category.id}
              >
                <div className="home-category-photo-frame">
                  <img
                    className={`home-category-photo ${category.imageClass}`}
                    src={category.image}
                    alt={category.imageAlt}
                    loading="lazy"
                  />
                  <span className="home-category-number">0{index + 1}</span>
                  <span className="home-category-caption">Mar Azul · {category.eyebrow}</span>
                </div>
                <div className="home-category-content">
                  <span className="home-kicker">{category.eyebrow}</span>
                  <h3>{category.title}</h3>
                  <p>{category.description}</p>
                  {index === 0 && (
                    <ul className="home-product-tags" aria-label="Variedad de congelados">
                      <li>Milanesas de pollo</li>
                      <li>Milanesas de merluza</li>
                      <li>Filet de merluza</li>
                      <li>Bocaditos</li>
                      <li>Patitas</li>
                      <li>Nuggets</li>
                    </ul>
                  )}
                  {index === 1 && (
                    <ul className="home-product-tags" aria-label="Productos de pollo">
                      <li>Trozado</li>
                      <li>Pata muslo</li>
                      <li>Pechuga</li>
                      <li>Menudos</li>
                      <li>Y más</li>
                    </ul>
                  )}
                  <a
                    className="home-category-link"
                    href={whatsappUrl(category.message)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {index === 0 ? "Ver congelados" : "Ver productos de pollo"}
                    <ArrowIcon />
                  </a>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="home-promo-band" data-reveal>
          <div className="home-promo-inner">
            <div className="home-promo-copy">
              <span className="home-kicker home-kicker-light">Mar Azul · Frescos y congelados</span>
              <h2>Un poquito de Mar Azul, <span>todos los días.</span></h2>
              <p>Encontrá opciones para resolver tus comidas y disfrutar en familia.</p>
              <a
                className="home-button home-button-light"
                href={whatsappUrl("Hola, quiero consultar por los productos de Mar Azul.")}
                target="_blank"
                rel="noreferrer"
              >
                Hablemos por WhatsApp <WhatsAppIcon />
              </a>
            </div>
            <div className="home-promo-image-wrap">
              <img
                src={`${import.meta.env.BASE_URL}precios.jpeg`}
                alt="Mar Azul, alimentos frescos y congelados"
                loading="lazy"
              />
            </div>
            <span className="home-promo-decoration" aria-hidden="true">✳</span>
          </div>
        </section>

        <section className="home-location section-wrap" id="encontranos">
          <div className="home-location-intro" data-reveal>
            <span className="home-kicker">Estamos cerca</span>
            <h2>Encontranos<span>.</span></h2>
            <p>Pasá por el local o escribinos. ¡Estamos para ayudarte!</p>
            <a
              className="home-button home-button-primary"
              href={whatsappUrl("Hola, quisiera consultar por Mar Azul.")}
              target="_blank"
              rel="noreferrer"
            >
              <WhatsAppIcon /> Consultar por WhatsApp
            </a>
          </div>

          <div className="home-location-details" data-reveal>
            <div className="home-info-row">
              <span className="home-info-icon"><span aria-hidden="true">◷</span></span>
              <div>
                <h3>Días y horarios</h3>
                <p><strong>Días:</strong> Lunes a sábado</p>
                <p><strong>Horario:</strong> 08:00 a 14:00</p>
              </div>
            </div>

            <div className="home-info-row">
              <span className="home-info-icon"><PinIcon /></span>
              <div>
                <h3>Zonas de atención</h3>
                <ul className="home-service-areas">
                  {serviceAreas.map((area) => <li key={area}>{area}</li>)}
                </ul>
              </div>
            </div>

            <div className="home-info-row">
              <span className="home-info-icon"><PinIcon /></span>
              <div>
                <h3>{localDetails.name}</h3>
                <p>{localDetails.address}</p>
                {localDetails.mapUrl ? (
                  <a href={localDetails.mapUrl} target="_blank" rel="noreferrer" className="home-map-link">
                    Abrir ubicación <ArrowIcon />
                  </a>
                ) : (
                  <span className="home-map-pending">Enlace de Google Maps a completar</span>
                )}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="home-footer">
        <a className="home-brand home-footer-brand" href="#inicio" aria-label="Mar Azul, volver al inicio">
          <img
            src={`${import.meta.env.BASE_URL}logo-marazul.jpeg`}
            alt=""
            className="home-brand-logo"
            loading="lazy"
          />
          <span className="home-brand-copy">
            <strong>Mar Azul</strong>
            <small>Frescos y congelados</small>
          </span>
        </a>
        <p>Buenos momentos, buenos sabores.</p>
        <button type="button" className="home-footer-access" onClick={manejarAcceso}>
          Acceso al sistema <ArrowIcon />
        </button>
      </footer>
    </div>
  );
}

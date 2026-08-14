// Página de entrada del servicio. No es una app: es la referencia rápida que
// ve un grupo cuando abre la URL del registro en el navegador. El contrato
// completo está en docs/api-registro-central.md.

const ENDPOINTS = [
  ["GET", "/api/registro/salud", "Verificar que la API key funciona"],
  ["POST", "/api/registro/usuarios", "Registrar un usuario (lo crea o lo vincula si ya existía)"],
  ["GET", "/api/registro/usuarios", "Listar los usuarios de tu aplicación"],
  ["GET", "/api/registro/usuarios/{uid}", "Datos de un usuario de tu aplicación"],
  ["PATCH", "/api/registro/usuarios/{uid}", "Editar el vínculo: rol_externo, id_externo, estado…"],
  ["POST", "/api/registro/login", "Verificar credenciales y obtener un token de sesión"],
  ["GET", "/api/registro/sesion", "Saber a quién corresponde un token"],
  ["PATCH", "/api/registro/sesion", "El usuario edita sus datos o cambia su contraseña"],
  ["POST", "/api/registro/logout", "Cerrar la sesión"],
];

export default function Inicio() {
  return (
    <main>
      <h1>Registro central de PP2</h1>
      <p className="subtitulo">
        Padrón de usuarios común a todos los proyectos de Prácticas Profesionalizantes 2 — ISFT
        N°177.
      </p>

      <p>
        Una persona es <strong>una sola identidad</strong> en toda la materia (email y contraseña) y
        se vincula a cada proyecto donde se registra. Las contraseñas viven únicamente acá: ningún
        proyecto las guarda ni las valida por su cuenta.
      </p>

      <h2>Endpoints</h2>
      <p>
        Todos piden la cabecera <code>X-API-Key</code>. Los de sesión, además,{" "}
        <code>Authorization: Bearer</code>.
      </p>

      <div className="tabla-scroll">
        <table>
          <thead>
            <tr>
              <th>Método</th>
              <th>Ruta</th>
              <th>Qué hace</th>
            </tr>
          </thead>
          <tbody>
            {ENDPOINTS.map(([metodo, ruta, descripcion]) => (
              <tr key={`${metodo} ${ruta}`}>
                <td className="metodo">{metodo}</td>
                <td className="metodo">{ruta}</td>
                <td>{descripcion}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Primer llamado</h2>
      <pre>
        <code>curl -H &quot;X-API-Key: pp2_...&quot; http://localhost:3000/api/registro/salud</code>
      </pre>

      <p>
        ¿No tenés API key todavía? Pedísela al administrador del registro: se genera con{" "}
        <code>npm run registro:app</code> y se muestra una sola vez.
      </p>

      <footer>
        Contrato completo, códigos de error y ejemplo de integración:{" "}
        <code>docs/api-registro-central.md</code>.
      </footer>
    </main>
  );
}

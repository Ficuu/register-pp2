/**
 * Alta y administración de las aplicaciones del registro central de PP2.
 *
 *   npm run registro:app -- --listar
 *   npm run registro:app -- "Gestión de Turnos" --responsable="Grupo 3" --email=grupo3@isft177.edu.ar
 *   npm run registro:app -- --regenerar=gestion-de-turnos
 *   npm run registro:app -- --baja=gestion-de-turnos
 *   npm run registro:app -- --alta=gestion-de-turnos
 *
 * La API key se imprime UNA sola vez, al crearla o regenerarla: en la base
 * queda solo su hash. Si un grupo la pierde, se regenera (la anterior deja de
 * funcionar en el acto).
 */
import { PrismaClient } from "@prisma/client";
import { generarApiKey, hashearApiKey } from "../src/lib/registro/apikey";

const prisma = new PrismaClient();

function slugificar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // saca tildes
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function opcion(argumentos: string[], nombre: string): string | undefined {
  const bandera = `--${nombre}`;
  const conIgual = argumentos.find((a) => a.startsWith(`${bandera}=`));
  if (conIgual) return conIgual.slice(bandera.length + 1);
  const indice = argumentos.indexOf(bandera);
  if (indice >= 0 && argumentos[indice + 1] && !argumentos[indice + 1].startsWith("--")) {
    return argumentos[indice + 1];
  }
  return undefined;
}

function mostrarKey(nombre: string, apiKey: string): void {
  console.log(`\n  Aplicación: ${nombre}`);
  console.log("  API key (se muestra una sola vez, guardala ahora):\n");
  console.log(`    ${apiKey}\n`);
  console.log("  Uso desde el proyecto:");
  console.log(`    curl -H "X-API-Key: ${apiKey}" http://localhost:3000/api/registro/salud\n`);
}

async function listar(): Promise<void> {
  const aplicaciones = await prisma.aplicacion.findMany({
    orderBy: { created_at: "asc" },
    include: { _count: { select: { registros: true } } },
  });

  if (aplicaciones.length === 0) {
    console.log("No hay aplicaciones registradas todavía.");
    return;
  }

  console.log("\n  slug                      usuarios  estado   nombre");
  console.log("  " + "-".repeat(70));
  for (const app of aplicaciones) {
    const estado = app.activo ? "activa " : "de baja";
    console.log(
      `  ${app.slug.padEnd(24)}  ${String(app._count.registros).padStart(8)}  ${estado}  ${app.nombre}`,
    );
  }
  console.log();
}

async function crear(nombre: string, argumentos: string[]): Promise<void> {
  const slug = slugificar(opcion(argumentos, "slug") ?? nombre);
  if (!slug) throw new Error("El nombre no genera un slug válido");

  const existente = await prisma.aplicacion.findUnique({ where: { slug } });
  if (existente) {
    throw new Error(`Ya existe una aplicación con el slug "${slug}" (usá --regenerar=${slug})`);
  }

  const { apiKey, prefijo } = generarApiKey();

  const aplicacion = await prisma.aplicacion.create({
    data: {
      nombre,
      slug,
      api_key_prefix: prefijo,
      api_key_hash: await hashearApiKey(apiKey),
      responsable: opcion(argumentos, "responsable") ?? null,
      email_contacto: opcion(argumentos, "email") ?? null,
    },
  });

  console.log(`\n✓ Aplicación creada (slug: ${aplicacion.slug})`);
  mostrarKey(aplicacion.nombre, apiKey);
}

async function regenerar(slug: string): Promise<void> {
  const aplicacion = await prisma.aplicacion.findUnique({ where: { slug } });
  if (!aplicacion) throw new Error(`No existe una aplicación con el slug "${slug}"`);

  const { apiKey, prefijo } = generarApiKey();
  await prisma.aplicacion.update({
    where: { id: aplicacion.id },
    data: { api_key_prefix: prefijo, api_key_hash: await hashearApiKey(apiKey) },
  });

  console.log(`\n✓ Key regenerada: la anterior dejó de funcionar`);
  mostrarKey(aplicacion.nombre, apiKey);
}

async function cambiarEstado(slug: string, activo: boolean): Promise<void> {
  const aplicacion = await prisma.aplicacion.findUnique({ where: { slug } });
  if (!aplicacion) throw new Error(`No existe una aplicación con el slug "${slug}"`);

  await prisma.aplicacion.update({ where: { id: aplicacion.id }, data: { activo } });
  console.log(`\n✓ "${aplicacion.nombre}" quedó ${activo ? "activa" : "de baja"}\n`);
}

async function main(): Promise<void> {
  const argumentos = process.argv.slice(2);

  if (argumentos.length === 0 || argumentos.includes("--ayuda") || argumentos.includes("-h")) {
    console.log(`
  Uso:
    npm run registro:app -- --listar
    npm run registro:app -- "Nombre del proyecto" [--slug=mi-proyecto] [--responsable="Grupo 3"] [--email=grupo3@isft177.edu.ar]
    npm run registro:app -- --regenerar=<slug>
    npm run registro:app -- --baja=<slug>
    npm run registro:app -- --alta=<slug>
`);
    return;
  }

  if (argumentos.includes("--listar")) return listar();

  const aRegenerar = opcion(argumentos, "regenerar");
  if (aRegenerar) return regenerar(aRegenerar);

  const aDarDeBaja = opcion(argumentos, "baja");
  if (aDarDeBaja) return cambiarEstado(aDarDeBaja, false);

  const aDarDeAlta = opcion(argumentos, "alta");
  if (aDarDeAlta) return cambiarEstado(aDarDeAlta, true);

  const nombre = argumentos.find((a) => !a.startsWith("--"))?.trim();
  if (!nombre) throw new Error("Falta el nombre de la aplicación (o usá --ayuda)");

  return crear(nombre, argumentos);
}

main()
  .catch((fallo) => {
    console.error(`\n✗ ${fallo instanceof Error ? fallo.message : fallo}\n`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

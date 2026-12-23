# Guiones de permisos

Cada rol ve y puede solo lo suyo. Cada guion revisa dos cosas: lo que muestra la pantalla y lo que responde el servidor si alguien se salta la pantalla. La tabla de permisos está en la [guía de uso](../GUIA_DE_USO.md#qué-puede-hacer-cada-rol). Cómo se usan: [README](README.md).

## ROL-01 · Visitante

- **Rol:** visitante
- **Pasos:** abrir Reportes, Muro y Solicitudes. Pedir al servidor los datos privados y los cambios del equipo.
- **Resultado esperado:** la pantalla dice que son privados. No hay campana. El servidor responde 401.

## ROL-02 · Administración

- **Rol:** `super_admin`
- **Pasos:** abrir Reportes y Solicitudes.
- **Resultado esperado:** ve pedidos, muro y «Datos personales», y tiene campana. El servidor le permite todo.

## ROL-03 · Coordinación

- **Rol:** `coordinator`
- **Pasos:** abrir Reportes y Solicitudes. Intentar borrar un pedido y leer las solicitudes de datos personales.
- **Resultado esperado:** ve pedidos, muro y campana, aprueba centros y ve su contacto. No ve «Datos personales» ni puede borrar pedidos: el servidor responde 403.

## ROL-04 · Medio verificado

- **Rol:** `official_media`
- **Pasos:** abrir Reportes, Muro y Solicitudes. Intentar leer pedidos y contactos.
- **Resultado esperado:** revisa el muro, aprueba centros y publica avisos. No ve pedidos, contactos ni campana: el servidor responde 403.

## ROL-05 · Reportero de campo

- **Rol:** `field_reporter`
- **Pasos:** abrir Reportes, Muro y Solicitudes. Intentar los cambios de coordinación.
- **Resultado esperado:** puede recibir donaciones. No ve pedidos ni muro, y no aprueba centros ni publica avisos: el servidor responde 403.

## ROL-06 · Gestor de centro

- **Rol:** `center_admin`
- **Pasos:** entrar sin centro asignado. Intentar cambiar un centro y leer pedidos.
- **Resultado esperado:** la pantalla dice que todavía no tiene centro. El servidor responde 403.

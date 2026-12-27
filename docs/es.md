# Corrupt Music en español

Corrupt Music permite escuchar música local en Discord. Cada servidor tiene sus propios turnos, votos y resumen. Todos los servidores de una instalación comparten la biblioteca.

## Prueba sin cuenta

Con Node.js 24.17 o superior, ejecuta `node src/preview.js` desde la carpeta del proyecto. Abre [la vista previa](http://127.0.0.1:8787/) y pulsa **ES**. Los dos servidores son ficticios y la prueba funciona sin audio. Pulsa Ctrl+C en la terminal para cerrarla.

## Configuración

1. Crea una aplicación en el [portal de Discord](https://discord.com/developers/applications). Instala el bot en cada servidor con los permisos para ver canales, enviar mensajes, insertar enlaces, conectarse y hablar. Usa los ámbitos `bot` y `applications.commands`.
2. Copia `.env.example` a `.env`. Define `DISCORD_TOKEN`, `GUILD_ID` y `BOT_LANGUAGE=es`. Para varios servidores usa `GUILD_IDS` con los identificadores separados por comas.
3. Añade archivos de audio que tengas permiso para reproducir a la carpeta `music/`. Puedes asignar una energía con un nombre como `[35] Artista - Título.wav`.
4. Con pnpm 11.25.0 ejecuta `pnpm install --frozen-lockfile --ignore-scripts` y después `pnpm start`. Si usas Docker, ejecuta `docker compose up -d --build` en su lugar.
5. Entra en un canal de voz y escribe `/play` para pedir una pista o `/radio` para iniciar la radio. Usa **Suave** o **Subir** para votar. El comando `/skip` requiere mayoría absoluta.

Para habilitar el panel local, define `DASHBOARD_PORT=8787` y reinicia. Docker Compose ya lo activa. Abre el enlace privado que aparece en la consola. El enlace permite controlar todos los servidores. No lo compartas ni publiques capturas de los registros. El audio se escucha en Discord.

[Guía de instalación completa en inglés](hosting.md) · [Crear modos de radio](plugins.md)

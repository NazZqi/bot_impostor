# Bot de Discord con TypeScript

Bot para jugar **El Impostor** en Discord usando `TypeScript` y `discord.js`.

## Requisitos

- Node.js 20 o superior
- Una aplicación creada en el portal de desarrolladores de Discord

## Puesta en marcha

1. Instala dependencias con `npm install`.
2. Crea un archivo `.env` usando `.env.example` como referencia.
3. Registra los comandos con `npm run register`.
4. Inicia el bot con `npm run dev`.

## Estructura

```text
src/
  commands.ts
  config.ts
  index.ts
  events/
    interactionCreate.ts
    messageCreate.ts
    ready.ts
  game/
    gameLogic.ts
  scripts/
    registerCommands.ts
```

## Comandos

- `/join`: te une a la sala de espera del canal actual
- `/start`: inicia la partida si eres el host
- `/status`: muestra el estado de la partida y quien falta por jugar

## Flujo de la partida

- Cada canal maneja su propia partida con un `GameManager`.
- El host inicia y el bot reparte palabras por DM.
- Cada jugador escribe una sola palabra cuando llega su turno.
- Al finalizar la ronda, el bot abre una votacion con botones.
- Si se elimina a un impostor, este puede intentar adivinar la palabra de los ciudadanos para ganar.

## Variables de entorno

- `DISCORD_TOKEN`: token del bot
- `DISCORD_CLIENT_ID`: client id de la aplicación
- `DISCORD_GUILD_ID`: servidor de pruebas para registrar comandos rápido

Si omites `DISCORD_GUILD_ID`, los comandos se registran globalmente y pueden tardar más en aparecer.

## Scripts

- `npm run dev`: arranca el bot en modo desarrollo
- `npm run build`: compila TypeScript a `dist`
- `npm run start`: ejecuta la versión compilada
- `npm run register`: registra los comandos slash

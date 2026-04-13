import { REST, Routes } from 'discord.js';

import { commands } from '../commands.js';
import { config } from '../config.js';

async function registerCommands() {
  const rest = new REST({ version: '10' }).setToken(config.token);
  const body = commands.map((command) => command.toJSON());

  if (config.guildId) {
    await rest.put(
      Routes.applicationGuildCommands(config.clientId, config.guildId),
      { body },
    );
    console.log(`Comandos registrados en el servidor ${config.guildId}.`);
    return;
  }

  await rest.put(Routes.applicationCommands(config.clientId), { body });
  console.log('Comandos registrados globalmente.');
}

registerCommands().catch((error) => {
  console.error('No se pudieron registrar los comandos.', error);
  process.exit(1);
});

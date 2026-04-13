import { Events, type Interaction } from 'discord.js';

import {
  handleButtonInteraction,
  handleChatCommand,
  handleModalInteraction,
} from '../commands.js';
import type { DiscordEvent } from '../types.js';

const interactionCreateEvent: DiscordEvent = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    if (!isInteraction(interaction)) {
      return;
    }

    try {
      if (interaction.isChatInputCommand()) {
        await handleChatCommand(interaction);
        return;
      }

      if (interaction.isButton()) {
        await handleButtonInteraction(interaction);
        return;
      }

      if (interaction.isModalSubmit()) {
        await handleModalInteraction(interaction);
      }
    } catch (error) {
      console.error('Error al procesar una interaccion.', error);

      const message = 'Hubo un error al ejecutar ese comando.';
      if (interaction.isRepliable() && (interaction.deferred || interaction.replied)) {
        await interaction.followUp({ content: message, flags: 64 });
        return;
      }

      if (interaction.isRepliable()) {
        await interaction.reply({ content: message, flags: 64 });
      }
    }
  },
};

function isInteraction(value: unknown): value is Interaction {
  return Boolean(value && typeof value === 'object' && 'isChatInputCommand' in value);
}

export default interactionCreateEvent;

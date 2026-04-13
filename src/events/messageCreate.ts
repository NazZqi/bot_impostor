import { Events, type Message } from 'discord.js';

import { handlePrefixedCommand, handleTurnMessage } from '../commands.js';
import type { DiscordEvent } from '../types.js';

const messageCreateEvent: DiscordEvent = {
  name: Events.MessageCreate,
  async execute(message) {
    if (!isMessage(message)) {
      return;
    }

    const handledCommand = await handlePrefixedCommand(message);
    if (handledCommand) {
      return;
    }

    await handleTurnMessage(message);
  },
};

function isMessage(value: unknown): value is Message {
  return Boolean(value && typeof value === 'object' && 'content' in value);
}

export default messageCreateEvent;

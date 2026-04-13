import { Client, Events } from 'discord.js';

import type { DiscordEvent } from '../types.js';

const readyEvent: DiscordEvent = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    if (!isDiscordClient(client)) {
      return;
    }

    console.log(`Bot conectado como ${client.user.tag}`);
  },
};

function isDiscordClient(value: unknown): value is Client<true> {
  return Boolean(value instanceof Client && value.user);
}

export default readyEvent;

import { Client, GatewayIntentBits } from 'discord.js';

import { config } from './config.js';
import { events } from './events/index.js';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

for (const event of events) {
  if (event.once) {
    client.once(event.name, (...args) => {
      void event.execute(...args);
    });
    continue;
  }

  client.on(event.name, (...args) => {
    void event.execute(...args);
  });
}

void client.login(config.token);

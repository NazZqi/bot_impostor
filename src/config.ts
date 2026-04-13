import 'dotenv/config';

const requiredVariables = [
  'DISCORD_TOKEN',
  'DISCORD_CLIENT_ID',
] as const;

for (const variableName of requiredVariables) {
  if (!process.env[variableName]) {
    throw new Error(`Falta la variable de entorno ${variableName}.`);
  }
}

export const config = {
  token: process.env.DISCORD_TOKEN as string,
  clientId: process.env.DISCORD_CLIENT_ID as string,
  guildId: process.env.DISCORD_GUILD_ID,
};

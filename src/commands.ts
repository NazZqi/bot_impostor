import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ChatInputCommandInteraction,
  MessageFlags,
  ModalBuilder,
  ModalSubmitInteraction,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  userMention,
  type CacheType,
  type InteractionReplyOptions,
  type Message,
} from 'discord.js';

import { GameManager } from './game/gameLogic.js';

const gameManager = new GameManager();
export const PREFIX = 'n!';

const COMMAND_JOIN = new SlashCommandBuilder()
  .setName('join')
  .setDescription('Te une a la sala de espera de El Impostor.');

const COMMAND_PANEL = new SlashCommandBuilder()
  .setName('panel')
  .setDescription('Publica un panel con botones para registrarse e iniciar la partida.');

const COMMAND_START = new SlashCommandBuilder()
  .setName('start')
  .setDescription('Inicia la partida actual. Solo puede hacerlo el host.');

const COMMAND_STATUS = new SlashCommandBuilder()
  .setName('status')
  .setDescription('Muestra el estado actual de la partida en este canal.');

export const commands = [COMMAND_JOIN, COMMAND_PANEL, COMMAND_START, COMMAND_STATUS];

export async function handleChatCommand(
  interaction: ChatInputCommandInteraction,
): Promise<void> {
  if (!interaction.inGuild() || !interaction.channel) {
    await replyEphemeral(interaction, 'Este bot solo funciona dentro de canales de servidor.');
    return;
  }

  if (interaction.commandName === 'join') {
    await handleJoinRequest(interaction, {
      replyMode: 'public',
    });
    return;
  }

  if (interaction.commandName === 'panel') {
    await interaction.reply({
      content: formatLobbyPanelText(interaction.channelId),
      components: buildLobbyRows(interaction.channelId),
    });
    return;
  }

  if (interaction.commandName === 'start') {
    await handleStartRequest(interaction);
    return;
  }

  if (interaction.commandName === 'status') {
    await replyEphemeral(
      interaction,
      gameManager.getStatus(interaction.guildId, interaction.channelId),
    );
  }
}

export async function handleTurnMessage(message: Message): Promise<void> {
  if (!message.inGuild() || message.author.bot) {
    return;
  }

  if (message.content.startsWith(PREFIX)) {
    return;
  }

  const game = gameManager.getGame(message.guildId, message.channelId);
  if (!game || game.phase !== 'playing') {
    return;
  }

  const result = gameManager.submitTurnWord(
    message.guildId,
    message.channelId,
    message.author.id,
    message.content,
  );

  if (!result.ok) {
    const currentPlayerId = game.turnOrder[game.currentTurnIndex];
    if (message.author.id === currentPlayerId) {
      await message.reply(result.error);
    }
    return;
  }

  if (!result.roundFinished) {
    await message.reply(
      `Caracteristica registrada. Sigue ${userMention(result.nextPlayerId as string)}.`,
    );
    return;
  }

  await message.channel.send({
    content: [
      'Se cerraron las palabras de la ronda.',
      'Ahora voten al jugador que creen que es el impostor.',
    ].join('\n'),
    components: buildVoteRows(game),
  });
}

export async function handlePrefixedCommand(message: Message): Promise<boolean> {
  if (!message.inGuild() || message.author.bot) {
    return false;
  }

  const rawContent = message.content.trim();
  if (!rawContent.toLowerCase().startsWith(PREFIX)) {
    return false;
  }

  const commandName = rawContent.slice(PREFIX.length).trim().toLowerCase();
  if (!commandName) {
    await message.reply(
      `Comandos disponibles: ${PREFIX}panel, ${PREFIX}join, ${PREFIX}start, ${PREFIX}status`,
    );
    return true;
  }

  if (commandName === 'join') {
    await handleJoinRequest(message, {
      replyMode: 'public',
    });
    return true;
  }

  if (commandName === 'panel') {
    await message.reply({
      content: formatLobbyPanelText(message.channelId),
      components: buildLobbyRows(message.channelId),
    });
    return true;
  }

  if (commandName === 'start') {
    await handleStartRequest(message);
    return true;
  }

  if (commandName === 'status') {
    await message.reply({
      content: gameManager.getStatus(message.guildId, message.channelId),
    });
    return true;
  }

  await message.reply(
    `No reconozco ese comando. Usa ${PREFIX}panel, ${PREFIX}join, ${PREFIX}start o ${PREFIX}status.`,
  );
  return true;
}

export async function handleButtonInteraction(
  interaction: ButtonInteraction<CacheType>,
): Promise<void> {
  if (!interaction.inGuild()) {
    await replyEphemeral(interaction, 'Esta accion solo funciona dentro de un servidor.');
    return;
  }

  const [action, channelId, targetId] = interaction.customId.split(':');
  if (channelId !== interaction.channelId) {
    await replyEphemeral(interaction, 'Ese boton pertenece a otra partida.');
    return;
  }

  if (action === 'vote') {
    if (!targetId) {
      await replyEphemeral(interaction, 'No pude identificar al jugador votado.');
      return;
    }

    const result = gameManager.castVote(
      interaction.guildId,
      interaction.channelId,
      interaction.user.id,
      targetId,
    );

    if (result.status === 'error') {
      await replyEphemeral(interaction, result.error);
      return;
    }

    if (result.status === 'waiting') {
      await replyEphemeral(
        interaction,
        `Tu voto fue registrado. Faltan ${result.remainingVotes} votos.`,
      );
      return;
    }

    if (result.status === 'tie') {
      await interaction.update({
        content: `Hubo empate entre ${result.tiedPlayerIds.map((id) => userMention(id)).join(', ')}. Se abre una nueva ronda.`,
        components: [],
      });

      await interaction.channel?.send(formatNextRoundMessage(result.game));
      return;
    }

    const eliminatedMention = userMention(result.eliminatedPlayerId);
    if (result.requiresGuess) {
      await interaction.update({
        content: `${eliminatedMention} era impostor. Tiene una ultima oportunidad para ganar adivinando la palabra de los ciudadanos.`,
        components: buildGuessRows(interaction.channelId, result.eliminatedPlayerId),
      });
      return;
    }

    if (result.impostorsWin) {
      await interaction.update({
        content: `${eliminatedMention} era ciudadano. Los impostores igualaron o superaron a los ciudadanos vivos, asi que ganan la partida.`,
        components: [],
      });
      gameManager.resetFinishedGame(interaction.guildId, interaction.channelId);
      return;
    }

    await interaction.update({
      content: `${eliminatedMention} fue eliminado y era ciudadano. Comienza una nueva ronda.`,
      components: [],
    });
    await interaction.channel?.send(formatNextRoundMessage(result.game));
    return;
  }

  if (action === 'lobbyjoin') {
    await handleJoinRequest(interaction, {
      replyMode: 'ephemeral',
    });
    return;
  }

  if (action === 'lobbystart') {
    await handleStartRequest(interaction);
    return;
  }

  if (action === 'guess') {
    if (targetId !== interaction.user.id) {
      await replyEphemeral(interaction, 'Solo el impostor eliminado puede responder.');
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(`guess-modal:${interaction.channelId}:${interaction.user.id}`)
      .setTitle('Palabra de los ciudadanos');

    const input = new TextInputBuilder()
      .setCustomId('citizen-word')
      .setLabel('Cual era la palabra de los ciudadanos')
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(30);

    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
    await interaction.showModal(modal);
  }
}

async function handleJoinRequest(
  interaction: ChatInputCommandInteraction | ButtonInteraction<CacheType> | Message,
  options: { replyMode: 'public' | 'ephemeral' },
): Promise<void> {
  if (!interaction.inGuild()) {
    await replyContextual(interaction, 'Este bot solo funciona dentro de canales de servidor.');
    return;
  }

  const result = gameManager.joinGame({
    guildId: interaction.guildId,
    channelId: interaction.channelId,
    userId: getActorId(interaction),
    username: getActorUsername(interaction),
    mention: userMention(getActorId(interaction)),
  });

  if (!result.ok) {
    await replyContextual(interaction, result.error);
    return;
  }

  const joinedPlayers = [...result.game.players.values()]
    .map((player) => player.mention)
    .join(', ');

  const hostMention = userMention(result.game.hostId);
  const content = [
    result.joined
      ? `${getActorMention(interaction)} se unio a la sala.`
      : `${getActorMention(interaction)} ya estaba registrado en la sala.`,
    `Host: ${hostMention}`,
    `Jugadores (${result.game.players.size}): ${joinedPlayers}`,
  ].join('\n');

  if (isMessage(interaction)) {
    await interaction.reply({ content });
    return;
  }

  if (options.replyMode === 'public' && interaction.isChatInputCommand()) {
    await interaction.reply({ content });
    return;
  }

  await replyEphemeral(interaction, content);
}

async function handleStartRequest(
  interaction: ChatInputCommandInteraction | ButtonInteraction<CacheType> | Message,
): Promise<void> {
  if (!interaction.inGuild()) {
    await replyContextual(interaction, 'Este bot solo funciona dentro de canales de servidor.');
    return;
  }

  const startResult = gameManager.startGame(
    interaction.guildId,
    interaction.channelId,
    getActorId(interaction),
  );

  if (!startResult.ok) {
    await replyContextual(interaction, startResult.error);
    return;
  }

  const dmFailures: string[] = [];
  for (const assignment of startResult.assignments) {
    try {
      const user = await interaction.client.users.fetch(assignment.playerId);
      const privateInfo =
        assignment.role === 'impostor'
          ? 'Eres Impostor.'
          : `Tu palabra es: ${assignment.word}`;

      await user.send(
        [
          'Comenzo una partida de El Impostor.',
          privateInfo,
          `Tu turno para decir una caracteristica es el numero ${assignment.turnNumber}.`,
        ].join('\n'),
      );
    } catch {
      dmFailures.push(assignment.username);
    }
  }

  const turnOrderText = startResult.game.turnOrder
    .map((playerId, index) => `${index + 1}. ${userMention(playerId)}`)
    .join('\n');

  const lines = [
    `Partida iniciada con ${startResult.assignments.length} jugadores.`,
    `Ronda ${startResult.game.roundNumber}.`,
    `Empieza ${userMention(startResult.firstPlayerId)}.`,
    'Orden de turno:',
    turnOrderText,
    `Cuando sea tu turno, escribe una sola caracteristica en ${interaction.channel}.`,
  ];

  if (dmFailures.length > 0) {
    lines.push(
      `No pude enviar DM a: ${dmFailures.join(', ')}. Deben habilitar mensajes directos del servidor.`,
    );
  }

  if (isMessage(interaction)) {
    await interaction.reply({ content: lines.join('\n') });
    return;
  }

  if (interaction.isButton()) {
    await interaction.reply({ content: lines.join('\n') });
    return;
  }

  await interaction.reply({ content: lines.join('\n') });
}

export async function handleModalInteraction(
  interaction: ModalSubmitInteraction<CacheType>,
): Promise<void> {
  if (!interaction.inGuild()) {
    await replyEphemeral(interaction, 'Esta accion solo funciona dentro de un servidor.');
    return;
  }

  const [action, channelId, userId] = interaction.customId.split(':');
  if (
    action !== 'guess-modal' ||
    channelId !== interaction.channelId ||
    userId !== interaction.user.id
  ) {
    await replyEphemeral(interaction, 'Esta respuesta no coincide con la partida activa.');
    return;
  }

  const guess = interaction.fields.getTextInputValue('citizen-word');
  const result = gameManager.submitImpostorGuess(
    interaction.guildId,
    interaction.channelId,
    interaction.user.id,
    guess,
  );

  if (!result.ok) {
    await replyEphemeral(interaction, result.error);
    return;
  }

  await interaction.reply({
    content: result.correct
      ? `Adivinaste correctamente. La palabra era "${result.answer}". Los impostores ganan.`
      : `Fallaste. La palabra correcta era "${result.answer}". Ganan los ciudadanos.`,
  });

  gameManager.resetFinishedGame(interaction.guildId, interaction.channelId);
}

function buildVoteRows(game: ReturnType<GameManager['getGame']>): ActionRowBuilder<ButtonBuilder>[] {
  if (!game) {
    return [];
  }

  const alivePlayers = [...game.players.values()].filter((player) => player.alive);
  const buttons = alivePlayers.map((player) =>
    new ButtonBuilder()
      .setCustomId(`vote:${game.channelId}:${player.id}`)
      .setLabel(player.username)
      .setStyle(ButtonStyle.Secondary),
  );

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let index = 0; index < buttons.length; index += 5) {
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        buttons.slice(index, index + 5),
      ),
    );
  }

  return rows;
}

function buildGuessRows(
  channelId: string,
  impostorId: string,
): ActionRowBuilder<ButtonBuilder>[] {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`guess:${channelId}:${impostorId}`)
        .setLabel('Responder palabra')
        .setStyle(ButtonStyle.Danger),
    ),
  ];
}

function buildLobbyRows(channelId: string): ActionRowBuilder<ButtonBuilder>[] {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`lobbyjoin:${channelId}`)
        .setLabel('Registrarse')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`lobbystart:${channelId}`)
        .setLabel('Empezar partida')
        .setStyle(ButtonStyle.Primary),
    ),
  ];
}

function formatLobbyPanelText(channelId: string): string {
  void channelId;
  return [
    'Sala de El Impostor',
    'Usa el boton "Registrarse" para entrar a la partida.',
    'Cuando todos esten listos, el host puede pulsar "Empezar partida".',
  ].join('\n');
}

function formatNextRoundMessage(game: NonNullable<ReturnType<GameManager['getGame']>>): string {
  const order = game.turnOrder
    .map((playerId, index) => `${index + 1}. ${userMention(playerId)}`)
    .join('\n');

  return [
    `Ronda ${game.roundNumber}.`,
    `Empieza ${userMention(game.turnOrder[0])}.`,
    'Orden de turno:',
    order,
    'Recuerden: una sola caracteristica y sin repetir dentro de la ronda.',
  ].join('\n');
}

async function replyEphemeral(
  interaction:
    | ChatInputCommandInteraction
    | ButtonInteraction<CacheType>
    | ModalSubmitInteraction<CacheType>,
  content: string,
): Promise<void> {
  const payload: InteractionReplyOptions = {
    content,
    flags: MessageFlags.Ephemeral,
  };

  if (interaction.deferred || interaction.replied) {
    await interaction.followUp(payload);
    return;
  }

  await interaction.reply(payload);
}

async function replyContextual(
  interaction: ChatInputCommandInteraction | ButtonInteraction<CacheType> | Message,
  content: string,
): Promise<void> {
  if (isMessage(interaction)) {
    await interaction.reply({ content });
    return;
  }

  await replyEphemeral(interaction, content);
}

function getActorId(
  interaction: ChatInputCommandInteraction | ButtonInteraction<CacheType> | Message,
): string {
  return isMessage(interaction) ? interaction.author.id : interaction.user.id;
}

function getActorUsername(
  interaction: ChatInputCommandInteraction | ButtonInteraction<CacheType> | Message,
): string {
  return isMessage(interaction) ? interaction.author.username : interaction.user.username;
}

function getActorMention(
  interaction: ChatInputCommandInteraction | ButtonInteraction<CacheType> | Message,
): string {
  return isMessage(interaction) ? interaction.author.toString() : interaction.user.toString();
}

function isMessage(
  interaction: ChatInputCommandInteraction | ButtonInteraction<CacheType> | Message,
): interaction is Message {
  return 'author' in interaction;
}

export type Role = 'citizen' | 'impostor';
export type Phase = 'lobby' | 'playing' | 'voting' | 'guessing' | 'finished';

export type PlayerState = {
  id: string;
  username: string;
  mention: string;
  role: Role | null;
  assignedWord: string | null;
  alive: boolean;
};

export type GameState = {
  key: string;
  guildId: string;
  channelId: string;
  hostId: string;
  phase: Phase;
  players: Map<string, PlayerState>;
  citizenWord: string | null;
  impostorWord: string | null;
  roundNumber: number;
  turnOrder: string[];
  currentTurnIndex: number;
  roundWords: Map<string, string>;
  usedWords: Set<string>;
  votes: Map<string, string>;
  lastEliminatedId: string | null;
};

export type StartGameResult =
  | {
      ok: true;
      game: GameState;
      assignments: Array<{
        playerId: string;
        username: string;
        role: Role;
        word: string;
        turnNumber: number;
      }>;
      firstPlayerId: string;
    }
  | {
      ok: false;
      error: string;
    };

export type TurnSubmissionResult =
  | {
      ok: true;
      game: GameState;
      acceptedWord: string;
      nextPlayerId: string | null;
      roundFinished: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export type VoteResolution =
  | {
      status: 'waiting';
      remainingVotes: number;
    }
  | {
      status: 'tie';
      tiedPlayerIds: string[];
      game: GameState;
    }
  | {
      status: 'eliminated';
      eliminatedPlayerId: string;
      eliminatedRole: Role;
      game: GameState;
      requiresGuess: boolean;
      citizensWin: boolean;
      impostorsWin: boolean;
    };

export type GuessResolution =
  | {
      ok: false;
      error: string;
    }
  | {
      ok: true;
      correct: boolean;
      game: GameState;
      answer: string;
    };

export type JoinResult =
  | {
      ok: true;
      game: GameState;
      joined: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export const WORD_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['Cafe', 'Te'],
  ['Perro', 'Lobo'],
  ['Playa', 'Piscina'],
  ['Pizza', 'Empanada'],
  ['Avion', 'Helicoptero'],
  ['Invierno', 'Otono'],
  ['Doctor', 'Enfermero'],
  ['Montana', 'Volcan'],
  ['Netflix', 'YouTube'],
  ['Chocolate', 'Vainilla'],
  ['Leon', 'Tigre'],
  ['Reloj', 'Cronometro'],
];

const MIN_PLAYERS = 3;

function channelKey(guildId: string, channelId: string): string {
  return `${guildId}:${channelId}`;
}

function shuffle<T>(items: readonly T[]): T[] {
  const clone = [...items];
  for (let index = clone.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [clone[index], clone[swapIndex]] = [clone[swapIndex], clone[index]];
  }
  return clone;
}

function normalizeRoundWord(rawWord: string): string {
  return rawWord.trim().toLocaleLowerCase('es');
}

export function isSingleWord(rawWord: string): boolean {
  return /^[\p{L}\p{N}-]+$/u.test(rawWord.trim());
}

export function getImpostorCount(playerCount: number): 1 | 2 {
  if (playerCount >= 7 && playerCount <= 12) {
    return 2;
  }

  return 1;
}

export class GameManager {
  private readonly games = new Map<string, GameState>();

  getGame(guildId: string, channelId: string): GameState | undefined {
    return this.games.get(channelKey(guildId, channelId));
  }

  joinGame(params: {
    guildId: string;
    channelId: string;
    userId: string;
    username: string;
    mention: string;
  }): JoinResult {
    const key = channelKey(params.guildId, params.channelId);
    let game = this.games.get(key);

    if (!game) {
      game = {
        key,
        guildId: params.guildId,
        channelId: params.channelId,
        hostId: params.userId,
        phase: 'lobby',
        players: new Map(),
        citizenWord: null,
        impostorWord: null,
        roundNumber: 0,
        turnOrder: [],
        currentTurnIndex: 0,
        roundWords: new Map(),
        usedWords: new Set(),
        votes: new Map(),
        lastEliminatedId: null,
      };
      this.games.set(key, game);
    }

    if (game.phase !== 'lobby') {
      return { ok: false, error: 'La partida ya comenzo y no acepta nuevos jugadores.' };
    }

    const alreadyJoined = game.players.has(params.userId);
    if (!alreadyJoined) {
      game.players.set(params.userId, {
        id: params.userId,
        username: params.username,
        mention: params.mention,
        role: null,
        assignedWord: null,
        alive: true,
      });
    }

    return { ok: true, game, joined: !alreadyJoined };
  }

  startGame(guildId: string, channelId: string, hostId: string): StartGameResult {
    const game = this.getGame(guildId, channelId);

    if (!game) {
      return { ok: false, error: 'No hay una sala de espera en este canal. Usa /join primero.' };
    }

    if (game.hostId !== hostId) {
      return { ok: false, error: 'Solo el host puede iniciar la partida.' };
    }

    if (game.phase !== 'lobby') {
      return { ok: false, error: 'La partida ya fue iniciada.' };
    }

    const players = [...game.players.values()];
    if (players.length < MIN_PLAYERS) {
      return { ok: false, error: 'Se necesitan al menos 3 jugadores para empezar.' };
    }

    if (players.length > 12) {
      return { ok: false, error: 'El maximo soportado por esta version es 12 jugadores.' };
    }

    const impostorCount = getImpostorCount(players.length);
    const [citizenWord, impostorWord] = shuffle(WORD_PAIRS)[0];
    const shuffledPlayers = shuffle(players);
    const impostorIds = new Set(
      shuffledPlayers.slice(0, impostorCount).map((player) => player.id),
    );

    for (const player of players) {
      const role: Role = impostorIds.has(player.id) ? 'impostor' : 'citizen';
      player.role = role;
      player.assignedWord = role === 'impostor' ? impostorWord : citizenWord;
      player.alive = true;
    }

    game.phase = 'playing';
    game.citizenWord = citizenWord;
    game.impostorWord = impostorWord;
    game.roundNumber = 1;
    game.turnOrder = shuffle(players.map((player) => player.id));
    game.currentTurnIndex = 0;
    game.roundWords = new Map();
    game.usedWords = new Set();
    game.votes = new Map();
    game.lastEliminatedId = null;

    return {
      ok: true,
      game,
      assignments: players.map((player) => ({
        playerId: player.id,
        username: player.username,
        role: player.role as Role,
        word: player.assignedWord as string,
        turnNumber: game.turnOrder.indexOf(player.id) + 1,
      })),
      firstPlayerId: game.turnOrder[0],
    };
  }

  submitTurnWord(
    guildId: string,
    channelId: string,
    userId: string,
    rawWord: string,
  ): TurnSubmissionResult {
    const game = this.getGame(guildId, channelId);
    if (!game) {
      return { ok: false, error: 'No hay una partida activa en este canal.' };
    }

    if (game.phase !== 'playing') {
      return { ok: false, error: 'Ahora mismo no estamos en fase de palabras.' };
    }

    const player = game.players.get(userId);
    if (!player || !player.alive) {
      return { ok: false, error: 'No participas en la ronda actual.' };
    }

    const currentPlayerId = game.turnOrder[game.currentTurnIndex];
    if (currentPlayerId !== userId) {
      return { ok: false, error: 'Aun no es tu turno.' };
    }

    if (!isSingleWord(rawWord)) {
      return { ok: false, error: 'Debes enviar exactamente una sola palabra.' };
    }

    const normalizedWord = normalizeRoundWord(rawWord);
    if (game.usedWords.has(normalizedWord)) {
      return { ok: false, error: 'Esa palabra ya se uso en esta ronda.' };
    }

    game.roundWords.set(userId, rawWord.trim());
    game.usedWords.add(normalizedWord);

    if (game.currentTurnIndex === game.turnOrder.length - 1) {
      game.phase = 'voting';
      game.currentTurnIndex += 1;
      game.votes = new Map();
      return {
        ok: true,
        game,
        acceptedWord: rawWord.trim(),
        nextPlayerId: null,
        roundFinished: true,
      };
    }

    game.currentTurnIndex += 1;
    return {
      ok: true,
      game,
      acceptedWord: rawWord.trim(),
      nextPlayerId: game.turnOrder[game.currentTurnIndex],
      roundFinished: false,
    };
  }

  castVote(
    guildId: string,
    channelId: string,
    voterId: string,
    targetId: string,
  ): VoteResolution | { status: 'error'; error: string } {
    const game = this.getGame(guildId, channelId);
    if (!game) {
      return { status: 'error', error: 'No hay una partida activa en este canal.' };
    }

    if (game.phase !== 'voting') {
      return { status: 'error', error: 'La votacion no esta habilitada.' };
    }

    const voter = game.players.get(voterId);
    const target = game.players.get(targetId);
    if (!voter || !voter.alive) {
      return { status: 'error', error: 'No puedes votar en esta ronda.' };
    }

    if (!target || !target.alive) {
      return { status: 'error', error: 'Ese jugador ya no esta disponible para votar.' };
    }

    game.votes.set(voterId, targetId);

    const alivePlayers = this.getAlivePlayers(game);
    if (game.votes.size < alivePlayers.length) {
      return {
        status: 'waiting',
        remainingVotes: alivePlayers.length - game.votes.size,
      };
    }

    const tally = new Map<string, number>();
    for (const votedPlayerId of game.votes.values()) {
      tally.set(votedPlayerId, (tally.get(votedPlayerId) ?? 0) + 1);
    }

    const highestVote = Math.max(...tally.values());
    const tiedPlayerIds = [...tally.entries()]
      .filter(([, count]) => count === highestVote)
      .map(([playerId]) => playerId);

    if (tiedPlayerIds.length > 1) {
      this.prepareNextRound(game);
      return { status: 'tie', tiedPlayerIds, game };
    }

    const eliminatedPlayerId = tiedPlayerIds[0];
    const eliminatedPlayer = game.players.get(eliminatedPlayerId);
    if (!eliminatedPlayer || !eliminatedPlayer.role) {
      return { status: 'error', error: 'No pude resolver la eliminacion.' };
    }

    eliminatedPlayer.alive = false;
    game.lastEliminatedId = eliminatedPlayerId;

    if (eliminatedPlayer.role === 'impostor') {
      game.phase = 'guessing';
      return {
        status: 'eliminated',
        eliminatedPlayerId,
        eliminatedRole: eliminatedPlayer.role,
        game,
        requiresGuess: true,
        citizensWin: false,
        impostorsWin: false,
      };
    }

    const aliveCitizens = this.getAlivePlayers(game).filter(
      (player) => player.role === 'citizen',
    ).length;
    const aliveImpostors = this.getAlivePlayers(game).filter(
      (player) => player.role === 'impostor',
    ).length;

    if (aliveImpostors >= aliveCitizens) {
      game.phase = 'finished';
      return {
        status: 'eliminated',
        eliminatedPlayerId,
        eliminatedRole: eliminatedPlayer.role,
        game,
        requiresGuess: false,
        citizensWin: false,
        impostorsWin: true,
      };
    }

    this.prepareNextRound(game);
    return {
      status: 'eliminated',
      eliminatedPlayerId,
      eliminatedRole: eliminatedPlayer.role,
      game,
      requiresGuess: false,
      citizensWin: false,
      impostorsWin: false,
    };
  }

  submitImpostorGuess(
    guildId: string,
    channelId: string,
    userId: string,
    guess: string,
  ): GuessResolution {
    const game = this.getGame(guildId, channelId);
    if (!game) {
      return { ok: false, error: 'No hay una partida activa en este canal.' };
    }

    if (game.phase !== 'guessing') {
      return { ok: false, error: 'No estamos esperando una respuesta del impostor.' };
    }

    if (game.lastEliminatedId !== userId) {
      return { ok: false, error: 'Solo el impostor eliminado puede responder.' };
    }

    const answer = (game.citizenWord ?? '').trim();
    const correct =
      guess.trim().localeCompare(answer, 'es', { sensitivity: 'base' }) === 0;

    game.phase = 'finished';
    return {
      ok: true,
      correct,
      game,
      answer,
    };
  }

  getStatus(guildId: string, channelId: string): string {
    const game = this.getGame(guildId, channelId);
    if (!game) {
      return 'No hay partida creada en este canal.';
    }

    if (game.phase === 'lobby') {
      const players = [...game.players.values()].map((player) => player.mention).join(', ');
      return [
        `Fase: lobby`,
        `Host: ${game.players.get(game.hostId)?.mention ?? `<@${game.hostId}>`}`,
        `Jugadores (${game.players.size}): ${players || 'ninguno'}`,
      ].join('\n');
    }

    if (game.phase === 'playing') {
      const pendingIds = game.turnOrder.slice(game.currentTurnIndex);
      const pendingPlayers = pendingIds
        .map((playerId) => game.players.get(playerId)?.mention)
        .filter(Boolean)
        .join(', ');
      const currentTurn = game.players.get(game.turnOrder[game.currentTurnIndex])?.mention;

      return [
        `Fase: ronda ${game.roundNumber}`,
        `Turno actual: ${currentTurn ?? 'desconocido'}`,
        `Faltan por hablar: ${pendingPlayers || 'nadie'}`,
      ].join('\n');
    }

    if (game.phase === 'voting') {
      const alivePlayers = this.getAlivePlayers(game);
      return [
        `Fase: votacion`,
        `Jugadores vivos: ${alivePlayers.map((player) => player.mention).join(', ')}`,
        `Votos recibidos: ${game.votes.size}/${alivePlayers.length}`,
      ].join('\n');
    }

    if (game.phase === 'guessing') {
      const player = game.lastEliminatedId
        ? game.players.get(game.lastEliminatedId)
        : undefined;
      return `Fase: desempate final. Esperando la respuesta de ${player?.mention ?? 'el impostor'}.`;
    }

    return 'La partida ya termino. Usa /join para crear una nueva.';
  }

  resetFinishedGame(guildId: string, channelId: string): void {
    const game = this.getGame(guildId, channelId);
    if (!game || game.phase !== 'finished') {
      return;
    }

    this.games.delete(channelKey(guildId, channelId));
  }

  private prepareNextRound(game: GameState): void {
    const alivePlayers = this.getAlivePlayers(game);
    game.phase = 'playing';
    game.roundNumber += 1;
    game.turnOrder = shuffle(alivePlayers.map((player) => player.id));
    game.currentTurnIndex = 0;
    game.roundWords = new Map();
    game.usedWords = new Set();
    game.votes = new Map();
    game.lastEliminatedId = null;
  }

  private getAlivePlayers(game: GameState): PlayerState[] {
    return [...game.players.values()].filter((player) => player.alive);
  }
}
